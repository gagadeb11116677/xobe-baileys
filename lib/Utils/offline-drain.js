/**
 * Keeps WhatsApp's offline notification queue moving until the server signals
 * CB:ib,,offline. WhatsApp sends live traffic only after this queue is drained.
 *
 * @param {{ ws: import('events').EventEmitter, sendNode: (node: object) => Promise<unknown>, sendMessageAck: (node: object) => Promise<unknown> }} sock
 * @param {{ logger?: { debug?: Function, info?: Function, warn?: Function, error?: Function }, batchSize?: number, idleMs?: number, maxRequests?: number }} options
 */
export const installOfflineDrain = (
  sock,
  { logger, batchSize = 100, idleMs = 3_000, maxRequests = 200 } = {},
) => {
  if (!sock?.ws || typeof sock.ws.on !== 'function') {
    throw new TypeError('installOfflineDrain requires sock.ws to be an EventEmitter');
  }
  if (typeof sock.sendNode !== 'function') {
    throw new TypeError('installOfflineDrain requires sock.sendNode');
  }
  if (typeof sock.sendMessageAck !== 'function') {
    throw new TypeError('installOfflineDrain requires sock.sendMessageAck');
  }
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new RangeError('batchSize must be a positive integer');
  }
  if (!Number.isFinite(idleMs) || idleMs < 1) {
    throw new RangeError('idleMs must be a positive number');
  }
  if (!Number.isInteger(maxRequests) || maxRequests < 0) {
    throw new RangeError('maxRequests must be a non-negative integer');
  }

  const { ws } = sock;
  let draining = false;
  let sinceRequest = 0;
  let requests = 0;
  let timer;
  let requestInFlight = false;
  let requestPending = false;
  let stopped = false;

  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
  };

  const armTimer = () => {
    clearTimer();
    if (!draining || stopped) return;
    timer = setTimeout(() => {
      timer = undefined;
      void requestBatch();
    }, idleMs);
    timer.unref?.();
  };

  const stopDraining = (reason) => {
    draining = false;
    requestPending = false;
    clearTimer();
    if (reason) logger?.warn?.(reason);
  };

  const requestBatch = async () => {
    if (!draining || stopped || requests >= maxRequests) {
      stopDraining('Offline drain: drain tidak aktif atau batas maksimum permintaan batch tercapai');
      return;
    }
    // A threshold-triggered request supersedes any idle timer armed by an
    // earlier frame; otherwise that stale timer could queue a duplicate batch.
    clearTimer();
    if (requestInFlight) {
      requestPending = true;
      return;
    }
    requestInFlight = true;
    requests += 1;
    sinceRequest = 0;
    try {
      await sock.sendNode({
        tag: 'ib',
        attrs: {},
        content: [{ tag: 'offline_batch', attrs: { count: String(batchSize) } }],
      });
    } catch (error) {
      logger?.warn?.({ err: error, request: requests }, 'Offline drain: gagal meminta batch berikutnya');
    } finally {
      requestInFlight = false;
      if (!draining || stopped) return;
      if (requestPending || sinceRequest >= batchSize) {
        requestPending = false;
        void requestBatch();
      } else {
        armTimer();
      }
    }
  };

  const onStatus = (node) => {
    // Defer invocation into a promise chain so both rejected and synchronous
    // send failures are contained while the websocket is closing.
    Promise.resolve()
      .then(() => sock.sendMessageAck(node))
      .catch((error) => {
        logger?.debug?.({ err: error }, 'Offline drain: gagal mengirim ACK status');
      });
  };

  const onPreview = () => {
    draining = true;
    sinceRequest = 0;
    requests = 0;
    requestPending = false;
    armTimer();
    logger?.debug?.('Offline drain: preview diterima, mulai menguras antrean');
  };

  const onFrame = (frame) => {
    if (
      draining &&
      !(frame instanceof Uint8Array) &&
      frame?.attrs?.offline !== undefined
    ) {
      sinceRequest += 1;
      if (sinceRequest >= batchSize) {
        void requestBatch();
      } else {
        armTimer();
      }
    }
  };

  const onOffline = (node) => {
    draining = false;
    requestPending = false;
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
    draining = false;
    requestPending = false;
    clearTimer();
    ws.off?.('CB:status', onStatus);
    ws.off?.('CB:ib,,offline_preview', onPreview);
    ws.off?.('frame', onFrame);
    ws.off?.('CB:ib,,offline', onOffline);
    ws.off?.('close', stop);
  };

  ws.on('CB:status', onStatus);
  ws.on('CB:ib,,offline_preview', onPreview);
  ws.on('frame', onFrame);
  ws.on('CB:ib,,offline', onOffline);
  ws.on('close', stop);

  return { stop };
};
