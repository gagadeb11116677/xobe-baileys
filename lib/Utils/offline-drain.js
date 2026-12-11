import { isOfflineFlag } from './offline-flag.js';

const makeOfflineBatchNode = (batchSize) => ({
    tag: 'ib',
    attrs: {},
    content: [{ tag: 'offline_batch', attrs: { count: String(batchSize) } }],
});

/**
 * Keep one offline_batch request outstanding until its frame quota arrives or
 * the stream goes idle. Live frames are deliberately ignored by this counter.
 *
 * @param {{ ws: import('events').EventEmitter, sendNode: (node: object) => Promise<unknown> }} sock
 * @param {{ logger?: { debug?: Function, info?: Function, warn?: Function }, batchSize?: number, idleMs?: number, emptyResponseTimeoutMs?: number, maxRequests?: number }} options
 */
export const installOfflineDrain = (
    sock,
    { logger, batchSize = 100, idleMs = 3_000, emptyResponseTimeoutMs = 30_000, maxRequests = 200 } = {},
) => {
    if (!sock?.ws || typeof sock.ws.on !== 'function') {
        throw new TypeError('installOfflineDrain requires sock.ws to be an EventEmitter');
    }
    if (typeof sock.sendNode !== 'function') {
        throw new TypeError('installOfflineDrain requires sock.sendNode');
    }
    if (!Number.isInteger(batchSize) || batchSize < 1) {
        throw new RangeError('batchSize must be a positive integer');
    }
    if (!Number.isFinite(idleMs) || idleMs < 1) {
        throw new RangeError('idleMs must be a positive number');
    }
    if (!Number.isFinite(emptyResponseTimeoutMs) || emptyResponseTimeoutMs < 1) {
        throw new RangeError('emptyResponseTimeoutMs must be a positive number');
    }
    if (!Number.isInteger(maxRequests) || maxRequests < 0) {
        throw new RangeError('maxRequests must be a non-negative integer');
    }

    const { ws } = sock;
    let draining = false;
    let stopped = false;
    let inFlight = false;
    let sendPending = false;
    let framesInBatch = 0;
    let requests = 0;
    let timer;

    const clearTimer = () => {
        if (timer) clearTimeout(timer);
        timer = undefined;
    };

    const stopDraining = (reason) => {
        draining = false;
        inFlight = false;
        sendPending = false;
        clearTimer();
        if (reason) logger?.warn?.(reason);
    };

    const armIdleTimer = () => {
        clearTimer();
        if (!draining || stopped) return;
        // An empty first page is not proof that the server has completed the
        // drain. Keep the single-flight lock and wait for CB:ib,,offline; never
        // issue a duplicate empty request merely because no frame arrived yet.
        const waitMs = framesInBatch === 0 ? emptyResponseTimeoutMs : idleMs;
        timer = setTimeout(() => {
            timer = undefined;
            if (!draining || stopped) return;
            // Never release the lock while the outbound write itself is pending.
            if (sendPending) {
                armIdleTimer();
                return;
            }
            if (framesInBatch === 0) {
                stopDraining('Offline drain: no frames or completion confirmation before response timeout');
                return;
            }
            // A partial page went idle. Only now is it safe to request the next
            // page; the previous page has yielded at least one frame.
            inFlight = false;
            void requestBatch();
        }, waitMs);
        timer.unref?.();
    };

    const requestBatch = async () => {
        if (!draining || stopped || inFlight) return;
        if (requests >= maxRequests) {
            stopDraining('Offline drain: batas maksimum permintaan batch tercapai');
            return;
        }

        inFlight = true;
        sendPending = true;
        framesInBatch = 0;
        requests += 1;
        clearTimer();
        try {
            await sock.sendNode(makeOfflineBatchNode(batchSize));
        }
        catch (error) {
            stopDraining('Offline drain: gagal mengirim permintaan batch');
            logger?.warn?.({ err: error, request: requests }, 'Offline drain: batch request failed');
            return;
        }
        finally {
            sendPending = false;
        }

        if (!draining || stopped) return;
        // A batch may already have completed while sendNode was awaiting its
        // WebSocket callback. The timer is the single-flight hand-off point.
        armIdleTimer();
    };

    const onPreview = () => {
        if (stopped || draining) return;
        draining = true;
        requests = 0;
        framesInBatch = 0;
        inFlight = false;
        sendPending = false;
        logger?.info?.('Offline drain: preview diterima, memulai batch pertama');
        void requestBatch();
    };

    const onFrame = (frame) => {
        if (
            !draining ||
            frame instanceof Uint8Array ||
            !isOfflineFlag(frame?.attrs?.offline) ||
            !inFlight
        ) return;

        framesInBatch += 1;
        if (framesInBatch >= batchSize && !sendPending) {
            // The current quota has been delivered. Keep a quiet period before
            // asking for another batch so the server can emit CB:ib,,offline.
            inFlight = false;
        }
        armIdleTimer();
    };

    const onOffline = (node) => {
        draining = false;
        inFlight = false;
        sendPending = false;
        clearTimer();
        const childCount = Array.isArray(node?.content)
            ? node.content.find((child) => child?.tag === 'offline')?.attrs?.count
            : undefined;
        logger?.info?.(
            { count: childCount === undefined ? undefined : Number(childCount), requests },
            'Offline drain: antrean tertunda selesai dikuras',
        );
    };

    const stop = () => {
        if (stopped) return;
        stopped = true;
        stopDraining();
        ws.off?.('CB:ib,,offline_preview', onPreview);
        ws.off?.('frame', onFrame);
        ws.off?.('CB:ib,,offline', onOffline);
        ws.off?.('close', stop);
    };

    ws.on('CB:ib,,offline_preview', onPreview);
    ws.on('frame', onFrame);
    ws.on('CB:ib,,offline', onOffline);
    ws.on('close', stop);

    return {
        stop,
        getState: () => ({ draining, inFlight, framesInBatch, requests, stopped }),
    };
};

/** Install the only top-level CB:status ACK handler for a receiving socket. */
export const installStatusAck = ({ ws, sendMessageAck, logger }) => {
    if (!ws || typeof ws.on !== 'function') {
        throw new TypeError('installStatusAck requires a websocket EventEmitter');
    }
    if (typeof sendMessageAck !== 'function') {
        throw new TypeError('installStatusAck requires sendMessageAck');
    }

    const acknowledged = new WeakSet();
    const acknowledgedIds = new Set();
    const onStatus = (node) => {
        if (!node || typeof node !== 'object' || acknowledged.has(node)) return;
        const stanzaId = node.attrs?.id;
        const ackKey = stanzaId ? `${node.attrs?.from || ''}:${stanzaId}` : undefined;
        if (ackKey && acknowledgedIds.has(ackKey)) return;
        acknowledged.add(node);
        if (ackKey) {
            acknowledgedIds.add(ackKey);
            if (acknowledgedIds.size > 4096) acknowledgedIds.delete(acknowledgedIds.values().next().value);
        }
        Promise.resolve()
            .then(() => sendMessageAck(node))
            .catch((error) => {
                // A status may arrive while the transport is closing. ACK is
                // best-effort and must not create an unhandled rejection.
                logger?.debug?.({ err: error }, 'Failed to ACK top-level status stanza');
            });
    };

    let stopped = false;
    const stop = () => {
        if (stopped) return;
        stopped = true;
        ws.off?.('CB:status', onStatus);
        ws.off?.('close', stop);
    };
    ws.on('CB:status', onStatus);
    ws.once?.('close', stop);
    return { stop };
};
