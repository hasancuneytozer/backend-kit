export interface PublicError {
    code: string;
    message: string;
    retryable: boolean;
    status: number;
}
export declare class BackendKitError extends Error {
    readonly code: string;
    constructor(code: string, message?: string, options?: ErrorOptions);
}
export type KnownErrors = ReadonlyMap<string, PublicError> | readonly PublicError[] | Readonly<Record<string, PublicError>>;
export declare function toPublicError(cause: unknown, knownErrors: KnownErrors): PublicError;
export interface ReadBoundedBytesOptions {
    maxBytes: number;
    declaredLength?: number;
    signal?: AbortSignal;
}
export declare function readBoundedBytes(source: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>, options: ReadBoundedBytesOptions): Promise<Uint8Array>;
/** Read a Fetch response body without buffering beyond the configured byte limit. */
export declare function readBoundedResponseBytes({ body, headers }: Pick<Response, 'body' | 'headers'>, options: Omit<ReadBoundedBytesOptions, 'declaredLength'>): Promise<Uint8Array>;
export interface HealthCheck {
    ok: boolean;
    code?: string;
    required?: boolean;
}
export type HealthChecks = Readonly<Record<string, boolean | HealthCheck>>;
export declare function healthSnapshot<T extends HealthChecks>(checks: T): {
    status: 'ok' | 'degraded' | 'error';
    checks: T;
};
export interface IntSettingOptions {
    defaultValue: number;
    min: number;
    max: number;
}
export declare function readIntSetting(raw: string | number | null | undefined, { defaultValue, min, max }: IntSettingOptions): number;
