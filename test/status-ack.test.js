import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { installStatusAck } from '../lib/Utils/offline-drain.js';

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('ACKs live, empty and backlog status stanzas exactly once', async () => {
  const ws = new EventEmitter();
  const acks = [];
  const ack = installStatusAck({ ws, sendMessageAck: async (node) => acks.push(node) });
  const liveStatus = { tag: 'status', attrs: { id: 'live-1', offline: '0' } };
  const emptyStatus = { tag: 'status', attrs: { id: 'empty-1' }, content: [] };
  const backlogStatus = { tag: 'status', attrs: { id: 'offline-1', offline: '1' } };

  ws.emit('CB:status', liveStatus);
  ws.emit('CB:status', emptyStatus);
  ws.emit('CB:status', backlogStatus);
  await tick();

  assert.deepEqual(acks, [liveStatus, emptyStatus, backlogStatus]);
  ack.stop();
});

test('status bursts and duplicate stanza IDs do not produce duplicate ACKs', async () => {
  const ws = new EventEmitter();
  const acks = [];
  const ack = installStatusAck({ ws, sendMessageAck: async (node) => acks.push(node) });
  const burst = Array.from({ length: 8 }, (_, i) => ({ tag: 'status', attrs: { id: `burst-${i}` } }));
  for (const node of burst) ws.emit('CB:status', node);
  ws.emit('CB:status', { tag: 'status', attrs: { id: 'burst-3' } });
  ws.emit('CB:status', burst[3]);
  await tick();

  assert.deepEqual(acks, burst);
  ack.stop();
});

test('ACK failures during socket close are safely contained', async () => {
  const ws = new EventEmitter();
  const failures = [];
  const ack = installStatusAck({
    ws,
    sendMessageAck: async () => { throw new Error('socket closed'); },
    logger: { debug: (...args) => failures.push(args) },
  });
  ws.emit('CB:status', { tag: 'status', attrs: { id: 'closing-1' } });
  await tick();
  assert.equal(failures.length, 1);
  ack.stop();
});

test('status ACK listener uninstalls when the websocket closes', () => {
  const ws = new EventEmitter();
  const ack = installStatusAck({ ws, sendMessageAck: async () => {} });
  assert.equal(ws.listenerCount('CB:status'), 1);
  ws.emit('close');
  assert.equal(ws.listenerCount('CB:status'), 0);
  ack.stop();
});
