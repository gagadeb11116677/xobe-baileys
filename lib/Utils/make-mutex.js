export const makeMutex = () => {
    const keyed = makeKeyedMutex();
    return { mutex: (code) => keyed.mutex(code) };
};

/**
 * Per-key FIFO mutex. Optional acquisition timeouts remove a waiter from the
 * queue without releasing a lock currently owned by another task.
 *
 * `mutex(task)` remains supported for callers that used the old global form.
 */
export const makeKeyedMutex = () => {
    const map = new Map();
    const fallbackKey = Symbol('global-mutex');

    const acquire = (entry, timeoutMs) => new Promise((resolve, reject) => {
        const waiter = { active: true, timer: undefined, grant: undefined };
        const grant = () => {
            if (!waiter.active) return;
            waiter.active = false;
            if (waiter.timer) clearTimeout(waiter.timer);
            entry.locked = true;
            let released = false;
            resolve(() => {
                if (released) return;
                released = true;
                while (entry.queue.length) {
                    const next = entry.queue.shift();
                    if (next.active) {
                        next.grant();
                        return;
                    }
                }
                entry.locked = false;
            });
        };
        waiter.grant = grant;

        if (!entry.locked) {
            grant();
            return;
        }

        entry.queue.push(waiter);
        if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
            waiter.timer = setTimeout(() => {
                if (!waiter.active) return;
                waiter.active = false;
                const index = entry.queue.indexOf(waiter);
                if (index !== -1) entry.queue.splice(index, 1);
                const error = new Error(`Timed out waiting ${timeoutMs}ms for message mutex`);
                error.name = 'MutexTimeoutError';
                reject(error);
            }, timeoutMs);
            // A caller awaiting the mutex timeout expects this promise to settle
            // even when no unrelated socket/timer keeps the event loop alive.
        }
    });

    const mutex = async (keyOrTask, taskOrTimeout, maybeTimeoutMs) => {
        const isLegacyGlobalCall = typeof keyOrTask === 'function';
        const key = isLegacyGlobalCall ? fallbackKey : keyOrTask;
        const task = isLegacyGlobalCall ? keyOrTask : taskOrTimeout;
        const timeoutMs = isLegacyGlobalCall ? undefined : maybeTimeoutMs;
        if (typeof task !== 'function') {
            throw new TypeError('Keyed mutex requires a task callback');
        }
        if (!isLegacyGlobalCall && (typeof key !== 'string' || !key)) {
            throw new TypeError('Keyed mutex requires a non-empty string key');
        }

        let entry = map.get(key);
        if (!entry) {
            entry = { locked: false, queue: [], users: 0 };
            map.set(key, entry);
        }
        entry.users++;
        let release;
        try {
            release = await acquire(entry, timeoutMs);
            return await task();
        }
        finally {
            release?.();
            entry.users--;
            if (entry.users === 0 && !entry.locked && entry.queue.length === 0 && map.get(key) === entry) {
                map.delete(key);
            }
        }
    };

    return { mutex };
};
