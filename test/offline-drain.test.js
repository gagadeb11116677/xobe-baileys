import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { installOfflineDrain } from '../lib/Utils/offline-drain.js';
import { isOfflineFlag } from '../lib/Utils/offline-flag.js';

const wait = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (predicate, timeoutMs = 2500) => {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('condition timed out');
    await wait(2);
  }
};
const makeSocket = (sendNode = async () => {}) => {
  const ws = new EventEmitter();
  return { ws, sendNode };
};

test('strict offline flag evaluator distinguishes offline="0" from "1"', () => {
  for (const value of [true, 1, '1', 'true', 'TRUE', 'yes', 'offline']) {
    assert.equal(isOfflineFlag(value), true, `expected ${String(value)} to be offline`);
  }
  for (const value of [false, 0, '0', 'false', 'FALSE', '', undefined, null]) {
    assert.equal(isOfflineFlag(value), false, `expected ${String(value)} to be live`);
  }
});

test('backlog sizes drain in pages without losing the empty, partial or large cases', async (t) => {
  const backlogSizes = [0, 1, 99, 100, 101, 200, 500, 1200];
  for (const backlogSize of backlogSizes) {
    await t.test(`backlog ${backlogSize}`, async () => {
      const ws = new EventEmitter();
      let remaining = backlogSize;
      let received = 0;
      let requestCount = 0;
      const sock = {
        ws,
        sendNode: async () => {
          requestCount += 1;
          setImmediate(() => {
            const count = Math.min(100, remaining);
            remaining -= count;
            for (let i = 0; i < count; i += 1) {
              received += 1;
              ws.emit('frame', { tag: 'message', attrs: { offline: '1' } });
            }
            if (remaining === 0) {
              ws.emit('CB:ib,,offline', {
                tag: 'ib', attrs: {}, content: [{ tag: 'offline', attrs: { count: String(received) } }],
              });
            }
          });
        },
      };
      const drain = installOfflineDrain(sock, { batchSize: 100, idleMs: 4, maxRequests: 50 });
      ws.emit('CB:ib,,offline_preview', { tag: 'ib', attrs: {} });
      await until(() => !drain.getState().draining);
      assert.equal(received, backlogSize);
      assert.equal(requestCount, Math.max(1, Math.ceil(backlogSize / 100)));
      assert.equal(drain.getState().inFlight, false);
      drain.stop();
    });
  }
});

test('offline_preview is single-flight while the previous offline_batch write is pending', async () => {
  const ws = new EventEmitter();
  let resolveSend;
  let requests = 0;
  const drain = installOfflineDrain({
    ws,
    sendNode: () => {
      requests += 1;
      return new Promise((resolve) => { resolveSend = resolve; });
    },
  }, { idleMs: 20 });

  ws.emit('CB:ib,,offline_preview', {});
  ws.emit('CB:ib,,offline_preview', {});
  ws.emit('frame', { tag: 'message', attrs: { offline: '1' } });
  ws.emit('CB:ib,,offline_preview', {});

  assert.equal(requests, 1);
  assert.equal(drain.getState().inFlight, true);
  assert.equal(drain.getState().framesInBatch, 1);
  resolveSend();
  await wait(5);
  assert.equal(requests, 1);
  drain.stop();
});

test('offline="0" live frames are ignored while offline="1" frames count toward the batch', async () => {
  const ws = new EventEmitter();
  let resolveSend;
  const drain = installOfflineDrain({
    ws,
    sendNode: () => new Promise((resolve) => { resolveSend = resolve; }),
  }, { idleMs: 500 });
  ws.emit('CB:ib,,offline_preview', {});
  ws.emit('frame', { tag: 'message', attrs: { offline: '0' } });
  assert.equal(drain.getState().framesInBatch, 0);
  ws.emit('frame', { tag: 'message', attrs: { offline: '1' } });
  assert.equal(drain.getState().framesInBatch, 1);
  resolveSend();
  drain.stop();
});

test('live message handler remains responsive while the offline drain is active', async () => {
  const ws = new EventEmitter();
  let liveProcessed = 0;
  const drain = installOfflineDrain({ ws, sendNode: async () => {} }, { idleMs: 500 });
  ws.on('CB:message', (node) => {
    if (!isOfflineFlag(node.attrs.offline)) liveProcessed += 1;
  });
  ws.emit('CB:ib,,offline_preview', {});
  ws.emit('CB:message', { tag: 'message', attrs: { offline: '0' } });
  assert.equal(liveProcessed, 1);
  assert.equal(drain.getState().framesInBatch, 0);
  drain.stop();
});
