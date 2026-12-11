import { createDecipheriv } from 'node:crypto';
import { PassThrough, Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const AES_CHUNK_SIZE = 16;
const DEFAULT_ORIGIN = 'https://web.whatsapp.com';
const toSmallestChunkSize = (num) => Math.floor(num / AES_CHUNK_SIZE) * AES_CHUNK_SIZE;

const getHttpStream = async (url, options = {}) => {
    const response = await fetch(url.toString(), {
        dispatcher: options.dispatcher,
        method: 'GET',
        headers: options.headers,
        signal: options.signal
    });
    if (!response.ok) {
        const error = options.httpErrorFactory?.(url, response.status)
            || Object.assign(new Error(`Failed to fetch stream from ${url}`), { statusCode: response.status, data: { url } });
        throw error;
    }
    if (!response.body) throw new Error(`Empty response body from ${url}`);
    return response.body instanceof Readable ? response.body : Readable.fromWeb(response.body);
};

/**
 * Download and decrypt an encrypted WhatsApp media body using a managed
 * stream pipeline. The returned PassThrough receives pipeline failures as
 * stream errors, while AbortSignal enforces the configured upper bound.
 */
export const downloadEncryptedContentPipeline = async (
    downloadUrl,
    { cipherKey, iv },
    { startByte, endByte, options, mediaDownloadTimeoutMs = 30_000, origin = DEFAULT_ORIGIN } = {}
) => {
    if (!Number.isFinite(mediaDownloadTimeoutMs) || mediaDownloadTimeoutMs < 1) {
        throw new RangeError('mediaDownloadTimeoutMs must be a positive number');
    }
    const timeoutSignal = AbortSignal.timeout(mediaDownloadTimeoutMs);
    const signal = options?.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
    let bytesFetched = 0;
    let startChunk = 0;
    let firstBlockIsIV = false;
    if (startByte) {
        const chunk = toSmallestChunkSize(startByte || 0);
        if (chunk) {
            startChunk = chunk - AES_CHUNK_SIZE;
            bytesFetched = chunk;
            firstBlockIsIV = true;
        }
    }
    const endChunk = endByte ? toSmallestChunkSize(endByte || 0) + AES_CHUNK_SIZE : undefined;
    const headersInit = options?.headers ? options.headers : undefined;
    const headers = {
        ...(headersInit
            ? Array.isArray(headersInit)
                ? Object.fromEntries(headersInit)
                : headersInit
            : {}),
        Origin: origin
    };
    if (startChunk || endChunk) {
        headers.Range = `bytes=${startChunk}-`;
        if (endChunk) headers.Range += endChunk;
    }

    const fetched = await getHttpStream(downloadUrl, {
        ...(options || {}),
        headers,
        signal,
        httpErrorFactory: options?.httpErrorFactory
    });
    let remainingBytes = Buffer.alloc(0);
    let aes;
    const pushBytes = (bytes, push) => {
        if (startByte || endByte) {
            const start = bytesFetched >= startByte ? undefined : Math.max(startByte - bytesFetched, 0);
            const end = bytesFetched + bytes.length < endByte ? undefined : Math.max(endByte - bytesFetched, 0);
            push(bytes.slice(start, end));
            bytesFetched += bytes.length;
        }
        else {
            push(bytes);
        }
    };
    const output = new Transform({
        transform(chunk, _encoding, callback) {
            let data = Buffer.concat([remainingBytes, chunk]);
            const decryptLength = toSmallestChunkSize(data.length);
            remainingBytes = data.slice(decryptLength);
            data = data.slice(0, decryptLength);
            if (!aes) {
                let ivValue = iv;
                if (firstBlockIsIV) {
                    ivValue = data.slice(0, AES_CHUNK_SIZE);
                    data = data.slice(AES_CHUNK_SIZE);
                }
                aes = createDecipheriv('aes-256-cbc', cipherKey, ivValue);
                if (endByte) aes.setAutoPadding(false);
            }
            try {
                pushBytes(aes.update(data), (bytes) => this.push(bytes));
                callback();
            }
            catch (error) {
                callback(error);
            }
        },
        final(callback) {
            try {
                // WhatsApp encrypted media may carry a non-AES trailer (for
                // example its media MAC). Preserve the upstream behavior and
                // ignore the final incomplete AES chunk rather than treating
                // that trailer as a truncated CBC block.
                if (!aes) throw new Error('Encrypted media payload contained no complete AES block');
                pushBytes(aes.final(), (bytes) => this.push(bytes));
                callback();
            }
            catch (error) {
                callback(error);
            }
        }
    });
    const decrypted = new PassThrough();
    // A listener prevents an early pipeline failure becoming an unhandled
    // EventEmitter error before a caller begins consuming the returned stream.
    decrypted.on('error', () => {});
    pipeline(fetched, output, decrypted, { signal }).catch((error) => {
        if (!decrypted.destroyed) decrypted.destroy(error);
    });
    return decrypted;
};
