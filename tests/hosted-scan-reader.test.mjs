import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { readHostedSheet, scanFailureDiagnostic } from "../src/lib/scan/hosted-reader.ts";
import { copyableRecoveryRows, parseManualScanDraft } from "../src/lib/down-sheet/manual-scan-draft.ts";
import { mergeReviewedRows, reviewScannedRows, usableScannedPage } from "../src/lib/down-sheet/down-sheet-scan-import.ts";

const request = {
  messages: [{ role: "user", content: [{ type: "text", text: "Synthetic sheet" }] }],
  response_format: { type: "json_schema", json_schema: { name: "synthetic", strict: true } },
};
const primary = "example/primary";
const primaryKey = "synthetic-primary";
const backupKey = "synthetic-backup";
const keyDigest = key => createHash("sha256").update(key).digest("hex");
const backup = "google/gemini-3.8-flash";
const approvedProvider = "google-vertex/global";
const approvedPolicy = {
  only: [approvedProvider],
  order: [approvedProvider],
  allow_fallbacks: false,
  data_collection: "deny",
  zdr: true,
  require_parameters: true,
};
const success = () => Response.json({ choices: [{ message: { content: '{"rows":[]}' } }] });
const error = status => Response.json({ error: { message: "private input excerpt", code: status } }, { status });

function reader(t, respond) {
  const calls = [];
  t.mock.method(globalThis, "fetch", (url, options) => {
    const args = { url, authorization: options.headers.Authorization, body: JSON.parse(options.body), signal: options.signal };
    calls.push(args);
    return respond(args, calls.length);
  });
  return {
    calls,
    run: options => readHostedSheet(request, {
      key: primaryKey,
      fallbackKey: backupKey,
      fallbackKeyDigest: keyDigest(backupKey),
      primaryModel: primary,
      fallbackProvider: approvedProvider,
      fallbackDataPolicy: "zdr-only",
      signal: new AbortController().signal,
      ...options,
    }),
  };
}

test("primary success preserves the exact request and makes one call", async t => {
  const { calls, run } = reader(t, success);
  assert.equal((await run()).ok, true);
  assert.deepEqual(calls.map(({ body, authorization }) => ({ body, authorization })), [
    { body: { ...request, model: primary }, authorization: "Bearer " + primaryKey },
  ]);
});

test("a retired primary falls back once with the same prompt and schema", async t => {
  const { calls, run } = reader(t, (_, count) => count === 1 ? error(404) : success());
  assert.equal((await run()).ok, true);
  assert.deepEqual(calls.map(call => call.body), [
    { ...request, model: primary },
    { ...request, model: backup, provider: approvedPolicy },
  ]);
  assert.deepEqual(calls.map(call => call.authorization), ["Bearer " + primaryKey, "Bearer " + backupKey]);
});

test("two provider errors stop with a diagnostic that contains no input", async t => {
  const { calls, run } = reader(t, (_, count) => error(count === 1 ? 502 : 503));
  const result = await run({ fallbackSetting: `  ${backup}  ` });
  assert.deepEqual(calls.map(call => call.body.model), [primary, backup]);
  assert.deepEqual(scanFailureDiagnostic(result), { upstreamStatus: 503, upstreamCode: "http", attempts: 2 });
  assert.doesNotMatch(JSON.stringify(result), /private input|synthetic-(primary|backup)/);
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
  assert.equal((await run({ fallbackSetting: " OFF " })).attempts, 1);
  assert.equal((await run({ primaryModel: backup })).attempts, 1);
  assert.deepEqual(calls.map(({ body, authorization }) => [body, authorization]), [
    [{ ...request, model: primary }, "Bearer " + primaryKey],
    [{ ...request, model: backup }, "Bearer " + primaryKey],
  ]);
});

test("a second call requires explicit approval of the model, endpoint and strict retention policy", async t => {
  const { calls, run } = reader(t, () => error(503));
  for (const disallowed of [
    { fallbackProvider: undefined, fallbackDataPolicy: undefined },
    { fallbackKey: undefined },
    { fallbackKey: primaryKey, fallbackKeyDigest: keyDigest(primaryKey) },
    { fallbackKey: "synthetic-key-after-rotation" },
    { fallbackKeyDigest: undefined },
    { fallbackKeyDigest: "malformed" },
    { fallbackProvider: undefined },
    { fallbackDataPolicy: undefined },
    { fallbackProvider: "google-ai-studio" },
    { fallbackProvider: "google-vertex" },
    { fallbackDataPolicy: "allow-safety-retention" },
    { fallbackSetting: "example/unapproved" },
  ]) {
    assert.equal((await run(disallowed)).attempts, 1);
  }
  assert.ok(calls.every(call => call.body.model === primary && !call.body.provider));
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

test("a syntactically malformed response body does not retry", async t => {
  const { calls, run } = reader(t, () => new Response('{"choices":'));
  assert.deepEqual(await run(), { ok: false, status: null, code: "invalid_response", attempts: 1 });
  assert.equal(calls.length, 1);
});

test("a response body interrupted during transport retries on the distinct model", async t => {
  const body = new ReadableStream({
    start(controller) {
      controller.error(new TypeError("Synthetic transport interruption"));
    },
  });
  const { calls, run } = reader(t, (_, count) => count === 1 ? new Response(body) : success());
  assert.equal((await run()).ok, true);
  assert.deepEqual(calls.map(call => call.body.model), [primary, backup]);
});

function readerClock(t) {
  let elapsed = 0;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(performance, "now", () => elapsed);
  t.mock.method(crypto.subtle, "digest", async (_algorithm, key) => new Uint8Array(createHash("sha256").update(key).digest()).buffer);
  return async (ms, clockMs = ms) => {
    elapsed += clockMs;
    t.mock.timers.tick(ms);
    await setImmediate();
  };
}

test("a hanging provider is aborted at its cap and the fallback gets only the remaining budget", async t => {
  const advance = readerClock(t);
  const marks = [];
  const { calls, run } = reader(t, ({ signal }) => {
    signal.addEventListener("abort", () => marks.push(performance.now()));
    return new Promise(() => {});
  });
  const pending = run({ budget: { attemptMs: 35, totalMs: 49 } });
  await advance(34);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].signal.aborted, false);
  await advance(1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls[1].signal.aborted, false);
  await advance(13);
  assert.equal(calls[1].signal.aborted, false);
  await advance(1);
  assert.deepEqual(await pending, { ok: false, status: null, code: "timeout", attempts: 2 });
  assert.deepEqual(marks, [35, 49]);
  assert.ok(calls.every(call => call.signal.aborted));
});

test("an exhausted overall budget does not start the fallback", async t => {
  const advance = readerClock(t);
  const { calls, run } = reader(t, () => new Promise(() => {}));
  const pending = run({ budget: { attemptMs: 35, totalMs: 49 } });
  await advance(35, 49);
  assert.deepEqual(await pending, { ok: false, status: null, code: "timeout", attempts: 1 });
  assert.equal(calls.length, 1);
});

test("a hanging response body is within the deadline", async t => {
  const advance = readerClock(t);
  const { calls, run } = reader(t, (_, count) => count === 1
    ? new Response(new ReadableStream({ start() {} }))
    : success());
  const pending = run({ budget: { attemptMs: 20, totalMs: 100 } });
  await advance(19);
  assert.equal(calls.length, 1);
  await advance(1);
  assert.equal((await pending).ok, true);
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


test("only a fully usable hosted page may contribute rows with verified page provenance", () => {
  const fleet = [{ id: "fixture-11", n: "90011" }];
  const { rows: [fixture] } = parseManualScanDraft("90011 | Synthetic repair", "1st");
  const recognized = { ...fixture, lineNumber: "03", pageNumber: 99 };
  const unknown = { ...recognized, busNumber: "90099" };
  for (const failed of [null, [], [unknown], [recognized, { ...recognized, confidence: null }], [recognized, null]]) {
    assert.equal(usableScannedPage(failed, 2, fleet), null);
  }
  assert.deepEqual(usableScannedPage([recognized, unknown], 2, fleet), [
    { ...recognized, pageNumber: 2 },
    { ...unknown, pageNumber: 2 },
  ]);
});

test("recovery copies edited checked rows and leaves unchecked and unmatched buses out", () => {
  const fleet = [{ id: "fixture-11", n: "90011" }, { id: "fixture-17", n: "90017" }];
  const { rows } = parseManualScanDraft(
    "90011 | Brake warning | Example Mobile Repair\n90017 | A-21\n90041 | Margin report", "2nd",
  );
  const reviewed = reviewScannedRows(rows, fleet);
  reviewed[0].reason = "Edited\nbrake warning";
  reviewed[1].selected = false;
  assert.equal(copyableRecoveryRows(reviewed), "90011\tEdited brake warning\tExample Mobile Repair");
  const { rows: pasted } = parseManualScanDraft(copyableRecoveryRows(reviewed), "2nd");
  assert.deepEqual(pasted.map(({ busNumber, reason, assignedTo }) => [busNumber, reason, assignedTo]), [
    ["90011", "Edited brake warning", "Example Mobile Repair"],
  ]);
  reviewed[0].selected = false;
  assert.equal(copyableRecoveryRows(reviewed), "");
});
