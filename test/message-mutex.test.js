import assert from 'node:assert/strict';
import test from 'node:test';
import { makeKeyedMutex, makeMutex } from '../lib/Utils/make-mutex.js';

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

test('per-chat mutex keeps FIFO ordering while allowing different chats to proceed', async () => {
  const mutex = makeKeyedMutex();
  const gate = deferred();
  const order = [];
  const first = mutex.mutex('chat-a', async () => {
    order.push('a1:start');
    await gate.promise;
    order.push('a1:end');
  });
  const second = mutex.mutex('chat-a', async () => { order.push('a2'); });
  const other = mutex.mutex('chat-b', async () => { order.push('b1'); });

  await other;
  assert.deepEqual(order, ['a1:start', 'b1']);
  gate.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(order, ['a1:start', 'b1', 'a1:end', 'a2']);
});

test('a queued chat task times out and does not poison the next waiter', async () => {
  const mutex = makeKeyedMutex();
  const gate = deferred();
  const first = mutex.mutex('chat-a', async () => gate.promise);
  await assert.rejects(
    mutex.mutex('chat-a', async () => 'never-run', 20),
    { name: 'MutexTimeoutError' },
  );
  gate.resolve();
  await first;
  assert.equal(await mutex.mutex('chat-a', async () => 'released'), 'released');
});

test('legacy makeMutex API remains globally serialized', async () => {
  const mutex = makeMutex();
  const gate = deferred();
  const order = [];
  const first = mutex.mutex(async () => {
    order.push(1);
    await gate.promise;
    order.push(2);
  });
  const second = mutex.mutex(async () => { order.push(3); });
  await Promise.resolve();
  assert.deepEqual(order, [1]);
  gate.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(order, [1, 2, 3]);
});
