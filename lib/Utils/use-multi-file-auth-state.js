import { mkdir, readFile, rename, stat, unlink, writeFile } from 'fs/promises';
import { join } from 'path';

// Each path has its own promise queue so independent key files can still be
// written in parallel, while reads/writes of the same file are serialized.
const fileQueues = new Map();
const withFileLock = async (path, callback) => {
    const previous = fileQueues.get(path) || Promise.resolve();
    let unlock;
    const gate = new Promise((resolve) => { unlock = resolve; });
    const queued = previous.then(() => gate);
    fileQueues.set(path, queued);
    await previous;
    try {
        return await callback();
    }
    finally {
        unlock();
        if (fileQueues.get(path) === queued) fileQueues.delete(path);
    }
};

const BufferJSON = {
    replacer: (_key, value) => {
        if (Buffer.isBuffer(value) || value instanceof Uint8Array || value?.type === 'Buffer') {
            return { type: 'Buffer', data: Buffer.from(value?.data || value).toString('base64') };
        }
        return value;
    },
    reviver: (_key, value) => {
        if (typeof value === 'object' && value !== null && value.type === 'Buffer' && typeof value.data === 'string') {
            return Buffer.from(value.data, 'base64');
        }
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
            const keys = Object.keys(value);
            if (keys.length > 0 && keys.every((key) => !Number.isNaN(Number.parseInt(key, 10)))) {
                const values = Object.values(value);
                if (values.every((item) => typeof item === 'number')) return Buffer.from(values);
            }
        }
        return value;
    },
};

const writeFileAtomically = async (filePath, content) => {
    const tempPath = `${filePath}.tmp.${process.pid}`;
    try {
        await writeFile(tempPath, content, { encoding: 'utf-8', mode: 0o600 });
        await rename(tempPath, filePath);
    }
    catch (error) {
        await unlink(tempPath).catch(() => undefined);
        throw error;
    }
};

/**
 * Stores the full authentication state in a single folder.
 * The optional logger receives warnings for rejected registered-state downgrades
 * and backup recovery events.
 */
export const useMultiFileAuthState = async (folder, logger = console) => {
    const fixFileName = (file) => file?.replace(/\//g, '__')?.replace(/:/g, '-');
    const credsPath = join(folder, fixFileName('creds.json'));
    const backupPath = `${credsPath}.bak`;
    let wasRegistered = false;
    let creds;

    const parseStoredFile = async (filePath) => {
        try {
            const raw = await readFile(filePath, { encoding: 'utf-8' });
            return { raw, data: JSON.parse(raw, BufferJSON.reviver) };
        }
        catch (error) {
            return { error };
        }
    };

    const writeBackupAtomically = async (raw) => {
        const tempPath = `${backupPath}.tmp.${process.pid}`;
        try {
            await writeFile(tempPath, raw, { encoding: 'utf-8', mode: 0o600 });
            await rename(tempPath, backupPath);
        }
        catch (error) {
            await unlink(tempPath).catch(() => undefined);
            throw error;
        }
    };

    // Recover before exposing state to the socket. A valid registered backup
    // wins over a corrupt or explicitly downgraded primary credentials file.
    const primary = await parseStoredFile(credsPath);
    const backup = await parseStoredFile(backupPath);
    const backupIsRegistered = backup.data?.registered === true;
    const primaryIsCorrupt = !!primary.error && primary.error.code !== 'ENOENT';
    const primaryIsMissing = primary.error?.code === 'ENOENT';
    const primaryWasDowngraded = primary.data?.registered === false;

    if (backupIsRegistered && (primaryIsCorrupt || primaryIsMissing || primaryWasDowngraded)) {
        await writeFileAtomically(credsPath, backup.raw);
        creds = backup.data;
        wasRegistered = true;
        logger?.warn?.(
            { file: 'creds.json', backup: 'creds.json.bak' },
            'Auth state: kredensial terdaftar dipulihkan dari backup atomik',
        );
    }
    else if (primary.data && !primary.error) {
        creds = primary.data;
        wasRegistered = creds.registered === true;
        // Bootstrap a backup for existing sessions created before v1.1.7.
        if (wasRegistered && !backupIsRegistered) {
            try {
                await writeBackupAtomically(primary.raw);
            }
            catch (error) {
                logger?.warn?.({ err: error }, 'Auth state: gagal membuat backup awal creds.json');
            }
        }
    }
    else {
        const { initAuthCreds } = await import('./auth-utils.js');
        creds = initAuthCreds();
    }

    const writeData = async (data, file) => {
        const filePath = join(folder, fixFileName(file));
        const isCredsFile = fixFileName(file) === fixFileName('creds.json');
        return withFileLock(filePath, async () => {
                if (isCredsFile && data?.registered === true) {
                    wasRegistered = true;
                }
                if (isCredsFile && wasRegistered && data?.registered === false) {
                    // The state object is shared with the caller; restore the
                    // in-memory latch as well as rejecting the disk downgrade.
                    if (data === creds) data.registered = true;
                    logger?.warn?.(
                        { file: 'creds.json', wasRegistered: true },
                        'Auth state: penulisan registered:false ditolak (anti-downgrade latch)',
                    );
                    return;
                }

                const serialized = JSON.stringify(data, BufferJSON.replacer);
                await writeFileAtomically(filePath, serialized);

                if (isCredsFile && data?.registered === true) {
                    try {
                        await writeBackupAtomically(serialized);
                    }
                    catch (error) {
                        // The primary credentials file is already atomically
                        // committed; report backup failure without pretending
                        // that the save itself was rolled back.
                        logger?.warn?.({ err: error }, 'Auth state: gagal memperbarui creds.json.bak');
                    }
                }
        });
    };

    const readData = async (file) => {
        try {
            const filePath = join(folder, fixFileName(file));
            return await withFileLock(filePath, async () => {
                const data = await readFile(filePath, { encoding: 'utf-8' });
                return JSON.parse(data, BufferJSON.reviver);
            });
        }
        catch {
            return null;
        }
    };

    const removeData = async (file) => {
        try {
            const filePath = join(folder, fixFileName(file));
            return withFileLock(filePath, async () => {
                try {
                    await unlink(filePath);
                }
                catch {
                }
            });
        }
        catch { }
    };

    const folderInfo = await stat(folder).catch(() => { });
    if (folderInfo) {
        if (!folderInfo.isDirectory()) {
            throw new Error(`found something that is not a directory at ${folder}, either delete it or specify a different location`);
        }
    }
    else {
        await mkdir(folder, { recursive: true });
    }

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    await Promise.all(ids.map(async (id) => {
                        let value = await readData(`${type}-${id}.json`);
                        if (type === 'app-state-sync-key' && value) {
                            const { proto } = await import('../../WAProto/index.js');
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        data[id] = value;
                    }));
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const file = `${category}-${id}.json`;
                            tasks.push(value ? writeData(value, file) : removeData(file));
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: async () => {
            return writeData(creds, 'creds.json');
        }
    };
};
