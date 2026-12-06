import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { installOfflineDrain } from '../lib/Utils/offline-drain.js';

const wait = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));
const makeSocket = () => {
  const ws = new EventEmitter();
  const sentNodes = [];
  const acks = [];
  return {
    ws,
    sentNodes,
    acks,
    sendNode: async (node) => { sentNodes.push(node); },
    sendMessageAck: async (node) => { acks.push(node); },
  };
};

test('ACKs standalone CB:status stanzas', async () => {
  const sock = makeSocket();
  const drain = installOfflineDrain(sock);
  const statusNode = { tag: 'status', attrs: { id: 'status-1' } };

  sock.ws.emit('CB:status', statusNode);
  await wait();

  assert.deepEqual(sock.acks, [statusNode]);
  drain.stop();
});

test('contains ACK failures while the websocket is closing', async () => {
  const sock = makeSocket();
  const errors = [];
  sock.sendMessageAck = async () => { throw new Error('socket closed'); };
  const drain = installOfflineDrain(sock, {
    logger: { debug: (...args) => errors.push(args) },
  });

  sock.ws.emit('CB:status', { tag: 'status', attrs: { id: 'status-2' } });
  await wait();

  assert.equal(errors.length, 1);
  drain.stop();
});

test('requests the next offline batch after batchSize offline frames', async () => {
  const sock = makeSocket();
  const drain = installOfflineDrain(sock, { batchSize: 100, idleMs: 5_000 });
  sock.ws.emit('CB:ib,,offline_preview', { tag: 'ib', attrs: {} });

  for (let i = 0; i < 100; i += 1) {
    sock.ws.emit('frame', { tag: 'message', attrs: { offline: 'true' } });
  }
  await wait();

  assert.equal(sock.sentNodes.length, 1);
  assert.deepEqual(sock.sentNodes[0], {
    tag: 'ib',
    attrs: {},
    content: [{ tag: 'offline_batch', attrs: { count: '100' } }],
  });
  drain.stop();
});

test('requests another batch after idleMs without offline frames', async () => {
  const sock = makeSocket();
  const drain = installOfflineDrain(sock, { batchSize: 100, idleMs: 100 });
  sock.ws.emit('CB:ib,,offline_preview', { tag: 'ib', attrs: {} });

  await wait(130);

  assert.equal(sock.sentNodes.length, 1);
  sock.ws.emit('CB:ib,,offline', { tag: 'ib', attrs: {}, content: [] });
  await wait(110);
  assert.equal(sock.sentNodes.length, 1);
  drain.stop();
});

test('stops draining when CB:ib,,offline arrives', async () => {
  const sock = makeSocket();
  const drain = installOfflineDrain(sock, { batchSize: 100, idleMs: 20 });
  sock.ws.emit('CB:ib,,offline_preview', { tag: 'ib', attrs: {} });
  sock.ws.emit('CB:ib,,offline', {
    tag: 'ib',
    attrs: {},
    content: [{ tag: 'offline', attrs: { count: '100' } }],
  });

  await wait(50);

  assert.equal(sock.sentNodes.length, 0);
  assert.equal(sock.ws.listenerCount('CB:ib,,offline_preview'), 1);
  drain.stop();
});

test('stop() clears timers and unregisters every drain listener', async () => {
  const sock = makeSocket();
  const drain = installOfflineDrain(sock, { idleMs: 20 });
  sock.ws.emit('CB:ib,,offline_preview', { tag: 'ib', attrs: {} });
  drain.stop();
  drain.stop();

  await wait(50);

  assert.equal(sock.sentNodes.length, 0);
  assert.equal(sock.ws.listenerCount('CB:status'), 0);
  assert.equal(sock.ws.listenerCount('CB:ib,,offline_preview'), 0);
  assert.equal(sock.ws.listenerCount('frame'), 0);
  assert.equal(sock.ws.listenerCount('CB:ib,,offline'), 0);
  assert.equal(sock.ws.listenerCount('close'), 0);
});
