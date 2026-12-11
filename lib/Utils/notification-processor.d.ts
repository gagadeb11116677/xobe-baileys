/** Process a notification under a mutex and ACK only after successful processing. */
export declare const processNotificationWithAck: <T>(args: {
    mutex: { mutex: <R>(task: () => Promise<R> | R) => Promise<R> };
    process: () => Promise<T> | T;
    ack: () => Promise<unknown> | unknown;
}) => Promise<T>;
