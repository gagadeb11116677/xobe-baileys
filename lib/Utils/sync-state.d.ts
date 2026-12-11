export type WASyncState = 'SYNC_PENDING' | 'SYNC_COMPLETE' | 'SYNC_UNCONFIRMED';
export declare const makeSyncStateTracker: (ev: any, options?: { fallbackTimeoutMs?: number }) => {
    setState: (state: WASyncState, source?: string) => boolean;
    getState: () => WASyncState | undefined;
    stop: () => void;
};
