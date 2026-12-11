import assert from 'node:assert/strict';
import { createCipheriv, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';
import { makeMutex } from '../lib/Utils/make-mutex.js';
import { processNotificationWithAck } from '../lib/Utils/notification-processor.js';
import { downloadEncryptedContentPipeline } from '../lib/Utils/messages-media-stream.js';

const logger = { error() {}, debug() {}, warn() {} };
const consume = async (stream) => {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
};
const makeEncrypted = (plaintext) => {
  const cipherKey = randomBytes(32);
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-256-cbc', cipherKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return { cipherKey, iv, ciphertext };
};
const startServer = async (handler, t) => {
  const server = createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    if (!server.listening) return;
    await new Promise((resolve) => server.close(resolve));
  });
  const address = server.address();
  return `http://127.0.0.1:${address.port}/media`;
};

 test('encrypted download succeeds through pipeline and decrypts the complete body', async (t) => {
  const plaintext = Buffer.from('server-sync snapshot media payload');
  const encrypted = makeEncrypted(plaintext);
  const url = await startServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.end(encrypted.ciphertext);
  }, t);

  const stream = await downloadEncryptedContentPipeline(url, encrypted, { mediaDownloadTimeoutMs: 1000 });
  assert.deepEqual(await consume(stream), plaintext);
});

test('remote HTTP stream drop rejects instead of leaving the encrypted download pending', async (t) => {
  const encrypted = makeEncrypted(Buffer.from('payload large enough to span the connection'));
  const url = await startServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.write(encrypted.ciphertext.subarray(0, 16));
    setTimeout(() => res.destroy(), 10);
  }, t);

  const stream = await downloadEncryptedContentPipeline(url, encrypted, { mediaDownloadTimeoutMs: 1000 });
  await assert.rejects(() => consume(stream));
});

test('download timeout aborts a server that never completes its body', async (t) => {
  const encrypted = makeEncrypted(Buffer.from('pending body'));
  const url = await startServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.flushHeaders();
    // The request is intentionally left open; AbortSignal.timeout must close it.
  }, t);

  const stream = await downloadEncryptedContentPipeline(url, encrypted, { mediaDownloadTimeoutMs: 30 });
  await assert.rejects(() => consume(stream));
});

test('readable source failure is propagated to the returned decrypted stream', async (t) => {
  const encrypted = makeEncrypted(Buffer.from('source failure payload'));
  const url = await startServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.write(encrypted.ciphertext.subarray(0, 16));
    setTimeout(() => res.destroy(), 5);
  }, t);

  const stream = await downloadEncryptedContentPipeline(url, encrypted, { mediaDownloadTimeoutMs: 1000 });
  await assert.rejects(() => consume(stream));
});

test('writable destination failure is propagated through pipeline', async (t) => {
  const encrypted = makeEncrypted(Buffer.from('destination error payload'));
  const url = await startServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.end(encrypted.ciphertext);
  }, t);

  const stream = await downloadEncryptedContentPipeline(url, encrypted, { mediaDownloadTimeoutMs: 1000 });
  stream.destroy(new Error('synthetic writable destination failure'));
  await assert.rejects(() => consume(stream), /synthetic writable destination failure/);
});

test('failed server_sync does not ACK success and immediately releases notification mutex', async (t) => {
  const encrypted = makeEncrypted(Buffer.from('server-sync partial snapshot'));
  const url = await startServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.write(encrypted.ciphertext.subarray(0, 16));
    setTimeout(() => res.destroy(), 5);
  }, t);
  const mutex = makeMutex();
  let acknowledgements = 0;

  await assert.rejects(() => processNotificationWithAck({
    mutex,
    process: async () => consume(await downloadEncryptedContentPipeline(url, encrypted, { mediaDownloadTimeoutMs: 1000 })),
    ack: async () => { acknowledgements += 1; },
  }));
  assert.equal(acknowledgements, 0);

  const nextResult = await processNotificationWithAck({
    mutex,
    process: async () => 'next-notification-processed',
    ack: async () => { acknowledgements += 1; },
  });
  assert.equal(nextResult, 'next-notification-processed');
  assert.equal(acknowledgements, 1);
});
