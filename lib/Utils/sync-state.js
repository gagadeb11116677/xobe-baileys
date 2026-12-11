/** Explicitly tracks server-confirmed versus fallback initial-sync completion. */
export const makeSyncStateTracker = (ev, { fallbackTimeoutMs = 30_000 } = {}) => {
    if (!ev || typeof ev.emit !== 'function' || typeof ev.on !== 'function') {
        throw new TypeError('makeSyncStateTracker requires an event buffer');
    }
    if (!Number.isFinite(fallbackTimeoutMs) || fallbackTimeoutMs < 1) {
        throw new RangeError('fallbackTimeoutMs must be a positive number');
    }

    let state;
    let fallbackTimer;
    const clearFallbackTimer = () => {
        if (fallbackTimer) clearTimeout(fallbackTimer);
        fallbackTimer = undefined;
    };
    const setState = (nextState, source = 'unspecified') => {
        if (!['SYNC_PENDING', 'SYNC_COMPLETE', 'SYNC_UNCONFIRMED'].includes(nextState)) {
            throw new TypeError(`Invalid sync state: ${nextState}`);
        }
        if (state === nextState || (state === 'SYNC_COMPLETE' && nextState !== 'SYNC_COMPLETE')) {
            return false;
        }
        // Initial sync cannot be re-opened by a late transport callback.
        if (nextState === 'SYNC_PENDING' && state !== undefined) return false;
        state = nextState;
        clearFallbackTimer();
        const detail = { state, source };
        ev.emit('sync.state', detail);
        ev.emit('connection.update', { syncState: state });
        if (state === 'SYNC_PENDING') {
            fallbackTimer = setTimeout(() => {
                fallbackTimer = undefined;
                setState('SYNC_UNCONFIRMED', 'fallback-timeout');
            }, fallbackTimeoutMs);
            fallbackTimer.unref?.();
        }
        return true;
    };

    const onBufferFlushed = ({ reason } = {}) => {
        // Only a timeout is evidence that the buffer had to be released by
        // fallback. Manual/deferred flushes do not prove the server is done.
        if (state === 'SYNC_PENDING' && reason === 'timeout') {
            setState('SYNC_UNCONFIRMED', 'buffer-timeout');
        }
    };
    ev.on('buffer.flushed', onBufferFlushed);

    return {
        setState,
        getState: () => state,
        stop: () => {
            clearFallbackTimer();
            ev.off?.('buffer.flushed', onBufferFlushed);
        },
    };
};
