import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BackendKitError, readBoundedBytes, toPublicError, healthSnapshot, readIntSetting } from '../src/dist/index.js';

const bytes = (...values) => new Uint8Array(values);
const stream = (...chunks) => new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(chunk); controller.close(); } });
const hasCode = code => error => error instanceof BackendKitError && error.code === code;

test('reads fragmented stream at exact limit', async () => {
  assert.deepEqual(await readBoundedBytes(stream(bytes(1, 2), bytes(3)), { maxBytes: 3 }), bytes(1, 2, 3));
});
test('limit plus one cancels stream', async () => {
  let cancelled = false;
  const source = new ReadableStream({ start(c) { c.enqueue(bytes(1, 2, 3, 4)); }, cancel() { cancelled = true; } });
  await assert.rejects(readBoundedBytes(source, { maxBytes: 3 }), hasCode('payload_too_large'));
  assert.equal(cancelled, true);
});
test('declared length rejects before obtaining iterator', async () => {
  let read = false;
  const source = { [Symbol.asyncIterator]() { read = true; throw Error('read'); } };
  await assert.rejects(readBoundedBytes(source, { maxBytes: 3, declaredLength: 4 }), hasCode('payload_too_large'));
  assert.equal(read, false);
});
test('async iterable receives return on overflow', async () => {
  let returned = false;
  const source = { [Symbol.asyncIterator]() { return { next: async () => ({ value: bytes(1, 2), done: false }), return: async () => { returned = true; return { done: true }; } }; } };
  await assert.rejects(readBoundedBytes(source, { maxBytes: 1 }), hasCode('payload_too_large'));
  assert.equal(returned, true);
});
test('abort interrupts a pending stream read and cancels', async () => {
  let cancelled = false;
  const source = new ReadableStream({ cancel() { cancelled = true; } });
  const controller = new AbortController();
  const result = readBoundedBytes(source, { maxBytes: 1, signal: controller.signal });
  controller.abort();
  await assert.rejects(result, hasCode('aborted'));
  assert.equal(cancelled, true);
});
test('pre-aborted signal is rejected', async () => {
  await assert.rejects(readBoundedBytes(stream(), { maxBytes: 1, signal: AbortSignal.abort() }), hasCode('aborted'));
});
test('rejects invalid byte options', async () => {
  for (const options of [{ maxBytes: 0 }, { maxBytes: 1.2 }, { maxBytes: 1, declaredLength: -1 }, { maxBytes: 1, declaredLength: NaN }]) {
    await assert.rejects(readBoundedBytes(stream(), options), hasCode('config_error'));
  }
});
test('returns only explicitly approved error fields', () => {
  const known = { code: 'missing', message: 'Not found', retryable: false, status: 404 };
  for (const list of [[known], new Map([['missing', known]]), { missing: known }]) {
    assert.deepEqual(toPublicError(new BackendKitError('missing', 'secret token'), list), known);
  }
});
test('masks unknown errors, including spoofed codes', () => {
  for (const error of [new Error('/private token=secret'), { code: 'missing', message: 'secret' }, new BackendKitError('other', 'raw response')]) {
    assert.deepEqual(toPublicError(error, []), { code: 'internal_error', message: 'Internal server error', retryable: false, status: 500 });
  }
});
test('health statuses reflect optional and required failures', () => {
  assert.equal(healthSnapshot({ db: true }).status, 'ok');
  assert.equal(healthSnapshot({ cache: { ok: false, required: false, code: 'down' } }).status, 'degraded');
  assert.equal(healthSnapshot({ cache: { ok: false, required: false }, db: false }).status, 'error');
  assert.equal(healthSnapshot({ db: { ok: false } }).status, 'error');
});
test('integer settings default, validate and respect bounds', () => {
  const options = { defaultValue: 5, min: 1, max: 10 };
  for (const raw of [undefined, null, '']) assert.equal(readIntSetting(raw, options), 5);
  for (const raw of ['1', 10, '+7']) assert.equal(readIntSetting(raw, options), Number(raw));
  for (const raw of [' ', '1.2', '1e1', 'no', 0, 11, 1.5, NaN]) assert.throws(() => readIntSetting(raw, options), hasCode('config_error'));
  assert.throws(() => readIntSetting('', { ...options, defaultValue: 20 }), hasCode('config_error'));
});
test('async iterable chunks are copied before producer reuses buffer', async () => {
  async function* source() { const chunk = bytes(1); yield chunk; chunk[0] = 2; yield chunk; }
  assert.deepEqual(await readBoundedBytes(source(), { maxBytes: 2 }), bytes(1, 2));
});
