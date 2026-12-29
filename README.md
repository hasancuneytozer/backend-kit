# Backend Kit

Small ESM utilities for Node.js 22+. No runtime dependencies.

```ts
import { readBoundedBytes, BackendKitError, toPublicError, healthSnapshot, readIntSetting } from '@agent-observatory/backend-kit';

const limit = readIntSetting(process.env.MAX_BYTES, { defaultValue: 1024, min: 1, max: 1_000_000 });
const bytes = await readBoundedBytes(request.body!, { maxBytes: limit, signal: request.signal });
const health = healthSnapshot({ database: true, cache: { ok: false, required: false, code: 'unavailable' } });
const safe = toPublicError(new BackendKitError('not_found', 'private details'), [
  { code: 'not_found', message: 'Not found', retryable: false, status: 404 }
]);
```

- `readBoundedBytes` accepts a web readable byte stream or async iterable and returns `Uint8Array`. Oversize data raises `payload_too_large`; abort raises `aborted`. A declared length above the limit is rejected before reading. Cancellation on early exit is best effort.
- `toPublicError` exposes only entries explicitly supplied as an array, map, or code-keyed object; unknown errors are masked as `internal_error`.
- `healthSnapshot` preserves checks and returns `ok`, `degraded` for optional failures, or `error` for required failures. Checks are booleans or `{ ok, code?, required? }`; required defaults to true.
- `readIntSetting` accepts integer strings or numbers, uses the default for missing/empty values, and raises `config_error` for invalid values or options.

Development: `npm install`, `npm run build`, `npm run typecheck`, `npm test`.
