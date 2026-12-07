import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { readHostedSheet, scanFailureDiagnostic } from "../src/lib/scan/hosted-reader.ts";
import { appendManualScanRepair, manualScanAssignment, parseManualScanDraft } from "../src/lib/down-sheet/manual-scan-draft.ts";
import { mergeReviewedRows, reviewScannedRows, usableScannedPage } from "../src/lib/down-sheet/down-sheet-scan-import.ts";
import { applyDownEntryToFleet } from "../src/lib/down-sheet/down-sheet-sync.ts";
import { saveDefectLogRecord } from "../src/lib/defects/defect-log-sync.ts";
import { downSheetGroup } from "../src/lib/down-sheet/down-sheet-view.ts";

const request = {
  messages: [{ role: "user", content: [{ type: "text", text: "Synthetic sheet" }] }],
  response_format: { type: "json_schema", json_schema: { name: "synthetic", strict: true } },
};
const primary = "example/primary";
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
    const args = { url, body: JSON.parse(options.body), signal: options.signal };
    calls.push(args);
    return respond(args, calls.length);
  });
  return {
    calls,
    run: options => readHostedSheet(request, {
      key: "synthetic-key",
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
  assert.deepEqual(calls.map(call => call.body), [{ ...request, model: primary }]);
});

test("a retired primary falls back once with the same prompt and schema", async t => {
  const { calls, run } = reader(t, (_, count) => count === 1 ? error(404) : success());
  assert.equal((await run()).ok, true);
  assert.deepEqual(calls.map(call => call.body), [
    { ...request, model: primary },
    { ...request, model: backup, provider: approvedPolicy },
  ]);
});

test("two provider errors stop with a diagnostic that contains no input", async t => {
  const { calls, run } = reader(t, (_, count) => error(count === 1 ? 502 : 503));
  const result = await run({ fallbackSetting: `  ${backup}  ` });
  assert.deepEqual(calls.map(call => call.body.model), [primary, backup]);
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
  assert.equal((await run({ fallbackSetting: " OFF " })).attempts, 1);
  assert.equal((await run({ primaryModel: backup })).attempts, 1);
  assert.deepEqual(calls.map(call => call.body.model), [primary, backup]);
});

test("a second call requires explicit approval of the model, endpoint and strict retention policy", async t => {
  const { calls, run } = reader(t, () => error(503));
  for (const disallowed of [
    { fallbackProvider: undefined, fallbackDataPolicy: undefined },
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


test("manual drafts recognize known vendors and leave other names unclassified", () => {
  const { rows } = parseManualScanDraft("90011 | Repair | Cummins\n90017 | Repair | Thermo King\n90021 | Repair | JD", "1st");
  assert.deepEqual(rows.map(row => [row.assignedTo, row.section]), [
    ["Cummins", "Vendor Repair"], ["Thermo King", "Vendor Repair"], ["JD", "Pending"],
  ]);
});

test("manual reassignment replaces all assignment fields and blank preserves all three", () => {
  const mechanic = { assignedTo: "JD", assignmentType: "Mechanic", section: "Scheduled Repair" };
  const vendor = { assignedTo: "Allison", assignmentType: "Vendor", section: "Vendor Repair" };
  const draft = { assignedTo: "", section: "Pending", reason: "Brake warning" };
  assert.deepEqual(manualScanAssignment({ ...draft, assignedTo: " Allison " }, mechanic), vendor);
  assert.deepEqual(manualScanAssignment({ ...draft, assignedTo: "JD", section: "Vendor Repair", assignmentType: "Mechanic" }, vendor), mechanic);
  assert.deepEqual(manualScanAssignment({ ...draft, assignedTo: " " }, vendor), vendor);
  assert.deepEqual(manualScanAssignment(draft, mechanic), mechanic);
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

test("a later selected draft assignment corrects a retained photo candidate for the same bus", () => {
  const fleet = [{ id: "fixture-11", n: "90011" }];
  const { rows } = parseManualScanDraft("90011 | Repair | Cummins\n90011 | Repair | JD", "1st");
  const reviewed = reviewScannedRows(rows, fleet);
  reviewed[1].assignmentType = "Mechanic";
  const [record] = mergeReviewedRows(reviewed, true);
  assert.deepEqual(manualScanAssignment(record), {
    assignedTo: "JD", assignmentType: "Mechanic", section: "Scheduled Repair",
  });
  reviewed[1].selected = false;
  assert.equal(mergeReviewedRows(reviewed, true)[0].assignedTo, "Cummins");
});


test("explicit and recognized off-property assignments survive the draft review", () => {
  const draft = { reason: "Brake warning", assignedTo: "Example Mobile Repair", section: "Pending" };
  const vendor = { assignedTo: draft.assignedTo, assignmentType: "Vendor", section: "Vendor Repair" };
  assert.equal(manualScanAssignment(draft), null);
  assert.deepEqual(manualScanAssignment({ ...draft, assignmentType: "Vendor" }), vendor);
  assert.deepEqual(manualScanAssignment({ ...draft, section: "Vendor Repair" }), vendor);
  assert.deepEqual(manualScanAssignment(draft, vendor), vendor);
  assert.equal(downSheetGroup({ ...draft, ...vendor, customReason: draft.reason }), "off-property");
  assert.equal(manualScanAssignment({ ...draft, assignedTo: "New name" }, vendor), null);
  assert.deepEqual(manualScanAssignment({ ...draft, assignedTo: "JD", assignmentType: "Mechanic" }, vendor), {
    assignedTo: "JD", assignmentType: "Mechanic", section: "Scheduled Repair",
  });
});

test("append to a deferred legacy row keeps the original defect identity and repair", () => {
  const bus = { id: "fixture-11", n: "90011", s: "out", l: "garage-1", defects: [] };
  const defect = {
    id: "original-defect", category: "Engine", issue: "Check engine light", details: "Existing reason",
    state: "deferred", operability: "down", source: "defect-log", reportedBy: "QA",
  };
  const saved = saveDefectLogRecord([bus], [], bus.id, defect, true, "2026-12-07T01:00:00.000Z");
  const [legacy] = saved.downEntries;
  assert.equal(legacy.workflow, "Deferred");
  assert.equal(legacy.defectId, defect.id);
  assert.equal(legacy.repairItems, undefined);
  const repair = { category: "Brakes", repair: "ABS warning", reason: "New synthetic draft reason" };
  const cards = appendManualScanRepair(legacy, repair);
  assert.deepEqual(cards.map(card => card.details), ["Existing reason", repair.reason]);
  const [changed] = applyDownEntryToFleet(saved.fleet, { ...legacy, repairItems: cards }, "2026-12-07T01:05:00.000Z");
  assert.equal(changed.defects.length, 2);
  assert.deepEqual(changed.defects.map(item => [item.id, item.issue, item.details]), [
    [defect.id, defect.issue, defect.details],
    ["downsheet-" + legacy.id + "-" + cards[1].id, repair.repair, repair.reason],
  ]);
  assert.equal(appendManualScanRepair(legacy, { category: defect.category, repair: defect.issue, reason: defect.details }).length, 1);
});
