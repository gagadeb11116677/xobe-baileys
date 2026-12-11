import assert from 'node:assert/strict';
import test from 'node:test';
import { makeEventBuffer } from '../lib/Utils/event-buffer.js';
import { makeSyncStateTracker } from '../lib/Utils/sync-state.js';

const logger = {
  debug() {}, trace() {}, warn() {},
  error() {},
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('server confirmation transitions SYNC_PENDING to SYNC_COMPLETE', () => {
  const ev = makeEventBuffer(logger, { bufferTimeoutMs: 500 });
  const tracker = makeSyncStateTracker(ev, { fallbackTimeoutMs: 800 });
  const states = [];
  ev.on('sync.state', (event) => states.push(event));

  ev.buffer();
  tracker.setState('SYNC_PENDING', 'initial-buffer');
  assert.equal(tracker.getState(), 'SYNC_PENDING');
  ev.flush('server');
  tracker.setState('SYNC_COMPLETE', 'server-offline-confirmation');

  assert.equal(tracker.getState(), 'SYNC_COMPLETE');
  assert.deepEqual(states.map(({ state }) => state), ['SYNC_PENDING', 'SYNC_COMPLETE']);
  assert.equal(ev.flush('server'), false);
  tracker.stop();
});

test('buffer timeout flushes once and marks SYNC_UNCONFIRMED', async () => {
  const ev = makeEventBuffer(logger, { bufferTimeoutMs: 25 });
  const tracker = makeSyncStateTracker(ev, { fallbackTimeoutMs: 250 });
  const states = [];
  let flushes = 0;
  ev.on('sync.state', ({ state }) => states.push(state));
  ev.on('buffer.flushed', () => { flushes += 1; });

  ev.buffer();
  tracker.setState('SYNC_PENDING', 'initial-buffer');
  await wait(60);

  assert.equal(tracker.getState(), 'SYNC_UNCONFIRMED');
  assert.deepEqual(states, ['SYNC_PENDING', 'SYNC_UNCONFIRMED']);
  assert.equal(flushes, 1);
  assert.equal(ev.flush('timeout'), false);
  assert.equal(flushes, 1);
  tracker.stop();
});

test('fallback state timer marks sync unconfirmed even after a manual flush', async () => {
  const ev = makeEventBuffer(logger, { bufferTimeoutMs: 500 });
  const tracker = makeSyncStateTracker(ev, { fallbackTimeoutMs: 25 });
  ev.buffer();
  tracker.setState('SYNC_PENDING', 'initial-buffer');
  ev.flush('manual');
  await wait(50);
  assert.equal(tracker.getState(), 'SYNC_UNCONFIRMED');
  tracker.stop();
});

test('flush is idempotent and continues delivering to listeners after a consumer throws', () => {
  const ev = makeEventBuffer(logger);
  let delivered = 0;
  ev.on('messages.upsert', () => { throw new Error('bad consumer'); });
  ev.on('messages.upsert', () => { delivered += 1; });

  ev.buffer();
  ev.emit('messages.upsert', { messages: [{ key: { id: 'm1', remoteJid: '1@s.whatsapp.net' } }], type: 'notify' });
  assert.equal(ev.flush('manual'), true);
  assert.equal(ev.flush('manual'), false);
  assert.equal(delivered, 1);
});

test('a late server confirmation can upgrade SYNC_UNCONFIRMED to SYNC_COMPLETE', () => {
  const ev = makeEventBuffer(logger);
  const tracker = makeSyncStateTracker(ev, { fallbackTimeoutMs: 1000 });
  tracker.setState('SYNC_PENDING');
  tracker.setState('SYNC_UNCONFIRMED', 'timeout');
  assert.equal(tracker.setState('SYNC_COMPLETE', 'server-offline-confirmation'), true);
  assert.equal(tracker.getState(), 'SYNC_COMPLETE');
  tracker.stop();
});
