export class BackendKitError extends Error {
    code;
    constructor(code, message = code, options) {
        super(message, options);
        this.name = 'BackendKitError';
        this.code = code;
    }
}
export function toPublicError(cause, knownErrors) {
    const code = cause instanceof BackendKitError ? cause.code : undefined;
    let known;
    if (code !== undefined) {
        if (knownErrors instanceof Map)
            known = knownErrors.get(code);
        else if (Array.isArray(knownErrors))
            known = knownErrors.find(item => item.code === code);
        else if (Object.prototype.hasOwnProperty.call(knownErrors, code))
            known = knownErrors[code];
    }
    return known
        ? { code: known.code, message: known.message, retryable: known.retryable, status: known.status }
        : { code: 'internal_error', message: 'Internal server error', retryable: false, status: 500 };
}
export async function readBoundedBytes(source, options) {
    return readBytes(source, options);
}
/** Read a Fetch response body without buffering beyond the configured byte limit. */
export async function readBoundedResponseBytes({ body, headers }, options) {
    if (!body)
        throw new BackendKitError('missing_body', 'Response has no body');
    const length = headers.get('content-length');
    // Only decimal lengths are usable as hints. Even a decimal too large for
    // Number must still exceed any valid maxBytes, not become a config error.
    const declaredLength = length !== null && /^\d+$/.test(length) ? Math.min(Number(length), Number.MAX_VALUE) : undefined;
    return readBytes(body, { ...options, declaredLength }, () => body.cancel());
}
function bestEffortCleanup(cleanup) {
    try {
        void Promise.resolve(cleanup()).catch(() => { });
    }
    catch { /* preserve original error */ }
}
async function readBytes(source, options, cancelBeforeRead) {
    const { maxBytes, declaredLength, signal } = options;
    if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || (declaredLength !== undefined && (typeof declaredLength !== 'number' || !Number.isFinite(declaredLength) || declaredLength < 0))) {
        throw new BackendKitError('config_error', 'Invalid byte limit or declared length');
    }
    if (signal?.aborted || (declaredLength !== undefined && declaredLength > maxBytes)) {
        const error = signal?.aborted
            ? new BackendKitError('aborted', 'Operation aborted')
            : new BackendKitError('payload_too_large', 'Byte limit exceeded');
        if (cancelBeforeRead)
            bestEffortCleanup(cancelBeforeRead);
        throw error;
    }
    const reader = 'getReader' in source ? source.getReader() : undefined;
    const iterator = reader ? undefined : source[Symbol.asyncIterator]();
    const chunks = [];
    let total = 0;
    let completed = false;
    let abortHandler;
    const aborted = new Promise((_, reject) => {
        abortHandler = () => reject(new BackendKitError('aborted', 'Operation aborted'));
        signal?.addEventListener('abort', abortHandler, { once: true });
    });
    try {
        while (true) {
            if (signal?.aborted)
                throw new BackendKitError('aborted', 'Operation aborted');
            const next = reader ? reader.read() : iterator.next();
            const result = signal ? await Promise.race([next, aborted]) : await next;
            if (result.done) {
                completed = true;
                break;
            }
            if (!(result.value instanceof Uint8Array))
                throw new TypeError('Source chunks must be Uint8Array');
            if (result.value.byteLength > maxBytes - total)
                throw new BackendKitError('payload_too_large', 'Byte limit exceeded');
            // Copy because producers may reuse their buffers between reads.
            chunks.push(Uint8Array.from(result.value));
            total += result.value.byteLength;
        }
        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.byteLength;
        }
        return bytes;
    }
    finally {
        if (abortHandler)
            signal?.removeEventListener('abort', abortHandler);
        if (!completed) {
            // Cleanup is best-effort: a blocked producer must not prevent abort from settling.
            bestEffortCleanup(() => reader ? reader.cancel() : iterator?.return?.());
        }
        if (reader)
            reader.releaseLock();
    }
}
export function healthSnapshot(checks) {
    let status = 'ok';
    for (const check of Object.values(checks)) {
        const ok = typeof check === 'boolean' ? check : check.ok;
        if (!ok) {
            if (typeof check === 'boolean' || check.required !== false)
                status = 'error';
            else if (status === 'ok')
                status = 'degraded';
        }
    }
    return { status, checks };
}
export function readIntSetting(raw, { defaultValue, min, max }) {
    if (![defaultValue, min, max].every(Number.isSafeInteger) || min > max || defaultValue < min || defaultValue > max) {
        throw new BackendKitError('config_error', 'Invalid integer setting options');
    }
    if (raw === undefined || raw === null || raw === '')
        return defaultValue;
    if ((typeof raw !== 'string' && typeof raw !== 'number') || (typeof raw === 'string' && !/^[+-]?\d+$/.test(raw))) {
        throw new BackendKitError('config_error', 'Invalid integer setting');
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < min || value > max)
        throw new BackendKitError('config_error', 'Integer setting out of range');
    return value;
}
