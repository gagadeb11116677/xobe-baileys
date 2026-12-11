import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('WAProto declares Sound Sticker wrapper and embedded audio field numbers', async () => {
  const schema = await read('../WAProto/WAProto.proto');
  assert.match(schema, /optional\s+FutureProofMessage\s+audioStickerMessage\s*=\s*134\s*;/);
  assert.match(schema, /optional\s+Message\.AudioMessage\s+audioMessage\s*=\s*26\s*;/);
});

test('static protobuf compatibility layer encodes the corresponding field tags', async () => {
  const implementation = await read('../WAProto/index.js');
  // Protobuf wire tags for length-delimited fields: (134 << 3) | 2 = 1074;
  // and (26 << 3) | 2 = 210.
  assert.match(implementation, /writer\.uint32\(210\)/);
  assert.match(implementation, /writer\.uint32\(1074\)/);
  assert.match(implementation, /Message\.AudioMessage\.decode/);
  assert.match(implementation, /FutureProofMessage\.decode/);
});
