import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { useMultiFileAuthState } from '../lib/Utils/use-multi-file-auth-state.js';

const makeLogger = () => {
  const warnings = [];
  return {
    warnings,
    warn: (...args) => warnings.push(args),
    info() {},
    debug() {},
    error() {},
  };
};

const makeFolder = async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'xobe-auth-state-'));
  t.after(async () => rm(folder, { recursive: true, force: true }));
  return folder;
};

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

test('rejects registered:false writes after credentials were registered', async (t) => {
  const folder = await makeFolder(t);
  const credsPath = join(folder, 'creds.json');
  await writeFile(credsPath, JSON.stringify({ registered: true, accountId: 'account-a' }));
  const logger = makeLogger();
  const { state, saveCreds } = await useMultiFileAuthState(folder, logger);

  state.creds.registered = false;
  await saveCreds();

  const persisted = await readJson(credsPath);
  assert.equal(persisted.registered, true);
  assert.equal(state.creds.registered, true);
  assert.equal(logger.warnings.length, 1);
  assert.match(String(logger.warnings[0][1]), /anti-downgrade latch/);
});

test('creates a registered credentials backup after an atomic save', async (t) => {
  const folder = await makeFolder(t);
  await writeFile(join(folder, 'creds.json'), JSON.stringify({ registered: false }));
  const { state, saveCreds } = await useMultiFileAuthState(folder, makeLogger());
  state.creds.registered = true;
  state.creds.accountId = 'account-b';

  await saveCreds();

  const primary = await readJson(join(folder, 'creds.json'));
  const backup = await readJson(join(folder, 'creds.json.bak'));
  assert.equal(primary.registered, true);
  assert.deepEqual(backup, primary);
});

test('restores corrupt creds.json from a valid registered .bak', async (t) => {
  const folder = await makeFolder(t);
  const primaryPath = join(folder, 'creds.json');
  const backupPath = join(folder, 'creds.json.bak');
  const backup = { registered: true, accountId: 'recovered-account' };
  await writeFile(primaryPath, '{ this is not valid JSON');
  await writeFile(backupPath, JSON.stringify(backup));
  const logger = makeLogger();

  const { state } = await useMultiFileAuthState(folder, logger);

  assert.equal(state.creds.registered, true);
  assert.equal(state.creds.accountId, 'recovered-account');
  assert.deepEqual(await readJson(primaryPath), backup);
  assert.equal(logger.warnings.length, 1);
});

test('restores creds.json when the primary file was downgraded to registered:false', async (t) => {
  const folder = await makeFolder(t);
  const primaryPath = join(folder, 'creds.json');
  const backupPath = join(folder, 'creds.json.bak');
  const backup = { registered: true, accountId: 'backup-account' };
  await writeFile(primaryPath, JSON.stringify({ registered: false, accountId: 'lost-state' }));
  await writeFile(backupPath, JSON.stringify(backup));

  const { state } = await useMultiFileAuthState(folder, makeLogger());

  assert.deepEqual(state.creds, backup);
  assert.deepEqual(await readJson(primaryPath), backup);
});
