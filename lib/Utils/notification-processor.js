/**
 * Run notification work under its mutex and send the protocol ACK only after
 * the work commits successfully. A rejected notification is left unacked so
 * the server can retry it.
 */
export const processNotificationWithAck = async ({ mutex, process, ack }) => {
    if (!mutex || typeof mutex.mutex !== 'function') {
        throw new TypeError('processNotificationWithAck requires a mutex');
    }
    if (typeof process !== 'function' || typeof ack !== 'function') {
        throw new TypeError('processNotificationWithAck requires process and ack callbacks');
    }

    const result = await mutex.mutex(process);
    await ack();
    return result;
};
