export declare const makeMutex: () => {
    mutex<T>(code: () => Promise<T> | T): Promise<T>;
};
export type Mutex = ReturnType<typeof makeMutex>;
export declare const makeKeyedMutex: () => {
    /** Backwards-compatible global mutex form. */
    mutex<T>(code: () => Promise<T> | T): Promise<T>;
    /** Per-key FIFO mutex with an optional acquisition timeout. */
    mutex<T>(key: string, task: () => Promise<T> | T, timeoutMs?: number): Promise<T>;
};
export type KeyedMutex = ReturnType<typeof makeKeyedMutex>;
