/**
 * WhatsApp encodes boolean-like stanza attributes as strings. In particular,
 * `offline="0"` is a live stanza and must never be routed to the offline queue.
 */
export const isOfflineFlag = (value) => value === true || value === 1 || (
    typeof value === 'string' &&
    value !== '' &&
    value !== '0' &&
    value.toLowerCase() !== 'false'
);
