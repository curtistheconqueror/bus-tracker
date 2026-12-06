import assert from "node:assert/strict";
import { test } from "node:test";
import { readHostedSheet, scanFailureDiagnostic } from "../src/lib/scan/hosted-reader.ts";
import { parseManualScanDraft } from "../src/lib/down-sheet/manual-scan-draft.ts";
import { mergeReviewedRows, reviewScannedRows } from "../src/lib/down-sheet/down-sheet-scan-import.ts";

const request = {
  messages: [{ role: "user", content: [{ type: "text", text: "Synthetic sheet" }] }],
  response_format: { type: "json_schema", json_schema: { name: "synthetic", strict: true } },
};
const primary = "example/primary";
const backup = "google/gemini-3.8-flash";
const success = () => Response.json({ choices: [{ message: { content: '{"rows":[]}' } }] });
const error = status => Response.json({ error: { message: "private input excerpt", code: status } }, { status });

function reader(t, respond) {
  const calls = [];
  t.mock.method(globalThis, "fetch", (url, options) => {
    const args = { url, body: JSON.parse(options.body), signal: options.signal };
    calls.push(args);
    return respond(args, calls.length);
  });
  return {
    calls,
    run: options => readHostedSheet(request, {
      key: "synthetic-key",
      primaryModel: primary,
      signal: new AbortController().signal,
      ...options,
    }),
  };
}

test("primary success preserves the exact request and makes one call", async t => {
  const { calls, run } = reader(t, success);
  assert.equal((await run()).ok, true);
  assert.deepEqual(calls.map(call => call.body), [{ ...request, model: primary }]);
});

test("a retired primary falls back once with the same prompt and schema", async t => {
  const { calls, run } = reader(t, (_, count) => count === 1 ? error(404) : success());
  assert.equal((await run()).ok, true);
  assert.deepEqual(calls.map(call => call.body), [
    { ...request, model: primary },
    { ...request, model: backup, provider: { require_parameters: true } },
  ]);
});

test("two provider errors stop with a diagnostic that contains no input", async t => {
  const { calls, run } = reader(t, (_, count) => error(count === 1 ? 502 : 503));
  const result = await run({ fallbackSetting: "  example/backup  " });
  assert.deepEqual(calls.map(call => call.body.model), [primary, "example/backup"]);
  assert.deepEqual(scanFailureDiagnostic(result), { upstreamStatus: 503, upstreamCode: "http", attempts: 2 });
  assert.doesNotMatch(JSON.stringify(result), /private input|synthetic-key/);
});

for (const status of [400, 401, 402, 403, 413, 422, 429]) {
  test(`HTTP ${status} does not retry invalid input, credentials, billing or shared limits`, async t => {
    const { calls, run } = reader(t, () => error(status));
    assert.deepEqual(await run(), { ok: false, status, code: "http", attempts: 1 });
    assert.equal(calls.length, 1);
  });
}

test("off and same-model settings leave only the configured primary", async t => {
  const { calls, run } = reader(t, () => error(503));
  for (const fallbackSetting of [" OFF ", primary]) {
    assert.equal((await run({ fallbackSetting })).attempts, 1);
  }
  assert.deepEqual(calls.map(call => call.body.model), [primary, primary]);
});

test("an error embedded in a successful HTTP envelope is never an empty scan", async t => {
  const { calls, run } = reader(t, (_, count) => count === 1
    ? Response.json({ error: { code: 502, message: "private text" } })
    : success());
  assert.equal((await run()).ok, true);
  assert.equal(calls.length, 2);
});

test("malformed success envelope is a failure rather than an empty scan or paid retry", async t => {
  const { calls, run } = reader(t, () => Response.json({}));
  assert.deepEqual(await run(), { ok: false, status: null, code: "invalid_response", attempts: 1 });
  assert.equal(calls.length, 1);
});

test("a hanging provider is aborted and the fallback has its own deadline", async t => {
  const marks = [];
  const { calls, run } = reader(t, ({ signal }) => {
    signal.addEventListener("abort", () => marks.push(performance.now()));
    return new Promise(() => {});
  });
  const budget = { attemptMs: 35, totalMs: 49 };
  assert.deepEqual(await run({ budget }), { ok: false, status: null, code: "timeout", attempts: 2 });
  assert.equal(calls.length, 2);
  assert.equal(marks.length, 2);
  assert.ok(calls.every(call => call.signal.aborted));
});

test("a hanging response body is within the deadline", async t => {
  const { calls, run } = reader(t, (_, count) => count === 1
    ? new Response(new ReadableStream({ start() {} }))
    : success());
  assert.equal((await run({ budget: { attemptMs: 20, totalMs: 100 } })).ok, true);
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls.length, 2);
});

test("request cancellation aborts only the active attempt", async t => {
  const abort = new AbortController();
  const { calls, run } = reader(t, () => new Promise(() => {}));
  const pending = run({ signal: abort.signal });
  abort.abort();
  assert.deepEqual(await pending, { ok: false, status: null, code: "cancelled", attempts: 1 });
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls.length, 1);
});

test("manual drafts accept typed or pasted rows and reuse fleet review", () => {
  const result = parseManualScanDraft("90011 | Brake warning | JD\n90017\tA-21\n90041 | Margin report", "2nd");
  const reviewed = reviewScannedRows(result.rows, [
    { id: "fixture-11", n: "90011" }, { id: "fixture-17", n: "90017" },
  ]);
  assert.deepEqual(reviewed.map(row => [row.busNumber, row.fleetMatch]), [
    ["90011", "matched"], ["90017", "matched"], ["90041", "unknown"],
  ]);
  assert.deepEqual(mergeReviewedRows(reviewed).map(row => [row.busId, row.shift]), [
    ["fixture-11", "2nd"], ["fixture-17", "2nd"],
  ]);
});

test("manual drafts cannot quietly accept malformed lines or an empty batch", () => {
  assert.match(parseManualScanDraft("", "1st").problem, /at least one/);
  assert.match(parseManualScanDraft("90011 | Report\n900xx | Report", "1st").problem, /Line 2/);
  assert.match(parseManualScanDraft("90011 |", "1st").problem, /Line 1/);
});
