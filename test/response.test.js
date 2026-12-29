import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BackendKitError, readBoundedResponseBytes } from '@agent-observatory/backend-kit';

const limit = 1024 * 1024; // G1 AO and G2 Runtime MCP response budget
const hasCode = code => error => error instanceof BackendKitError && error.code === code;

test('accepts fragmented UTF-8 JSON at 1 MiB minus one and exactly 1 MiB', async () => {
  for (const size of [limit - 1, limit]) {
    const json = JSON.stringify({ value: 'é' + 'x'.repeat(size - 14) });
    const bytes = new TextEncoder().encode(json);
    assert.equal(bytes.length, size);
    const body = new ReadableStream({ start(controller) {
      const split = bytes.indexOf(0xc3) + 1;
      controller.enqueue(bytes.subarray(0, split));
      controller.enqueue(bytes.subarray(split));
      controller.close();
    } });
    const response = new Response(body, { headers: { 'content-length': String(size) } });
    assert.deepEqual(await readBoundedResponseBytes(response, { maxBytes: limit }), bytes);
    assert.equal(body.locked, false);
  }
});

test('stops at the first overflowing chunk, regardless of absent, unusable or low length hint', async () => {
  for (const length of [null, '1, 2', '1']) {
    let pulls = 0;
    let cancels = 0;
    const body = new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(++pulls === 1 ? limit : 1)); },
      cancel() { cancels++; },
    }, { highWaterMark: 0 });
    const response = new Response(body, { headers: length === null ? {} : { 'content-length': length } });
    await assert.rejects(readBoundedResponseBytes(response, { maxBytes: limit }), hasCode('payload_too_large'));
    assert.equal(pulls, 2);
    assert.equal(cancels, 1);
    assert.equal(body.locked, false);
  }
});

test('oversized Content-Length cancels without pulling, even if cleanup never settles', { timeout: 1000 }, async () => {
  for (const length of [String(limit + 1), '9'.repeat(400)]) {
    let cancels = 0;
    let pulls = 0;
    const body = new ReadableStream({
      pull() { pulls++; },
      cancel() { cancels++; return new Promise(() => {}); },
    }, { highWaterMark: 0 });
    const response = new Response(body, { headers: { 'content-length': length } });
    await assert.rejects(readBoundedResponseBytes(response, { maxBytes: limit }), hasCode('payload_too_large'));
    assert.equal(pulls, 0);
    assert.equal(cancels, 1);
    assert.equal(body.locked, false);
  }
});

test('cancels and unlocks both pre-aborted and pending response bodies', { timeout: 1000 }, async () => {
  for (const preAborted of [true, false]) {
    const controller = new AbortController();
    let pulls = 0;
    let cancels = 0;
    const body = new ReadableStream({
      pull() { pulls++; controller.abort(); },
      cancel() { cancels++; return Promise.reject(new Error('cleanup failed')); },
    }, { highWaterMark: 0 });
    if (preAborted) controller.abort();
    await assert.rejects(readBoundedResponseBytes(new Response(body), { maxBytes: limit, signal: controller.signal }), hasCode('aborted'));
    assert.equal(pulls, preAborted ? 0 : 1);
    assert.equal(cancels, 1);
    assert.equal(body.locked, false);
  }
});

test('distinguishes a missing body from an empty byte stream', async () => {
  await assert.rejects(readBoundedResponseBytes(new Response(null), { maxBytes: limit }), hasCode('missing_body'));
  assert.deepEqual(await readBoundedResponseBytes(new Response(''), { maxBytes: limit }), new Uint8Array());
});
