import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { readHostedSheet, scanFailureDiagnostic } from "../src/lib/scan/hosted-reader.ts";
import { copyableRecoveryRows, parseManualScanDraft, reviewManualDraftRows } from "../src/lib/down-sheet/manual-scan-draft.ts";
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
const clipboardHeader = "Bus\tReason\tMechanic / Vendor\tCategory\tRepair";
const recoveryHeader = clipboardHeader + "\tFleetStep recovery draft";
const recoveryEnd = "End of FleetStep recovery draft\t";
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
  reviewed[0] = {
    ...reviewed[0], reason: "Edited\nABS warning | reported on paper",
    category: "Cooling System", repair: "Coolant leak",
  };
  reviewed[1].selected = false;
  Object.freeze(reviewed);
  reviewed.forEach(Object.freeze);
  const copied = copyableRecoveryRows(reviewed);
  assert.equal(copied, recoveryHeader + '\n90011\tText: "Edited\\nABS warning | reported on paper"\tExample Mobile Repair\tCooling System\tCoolant leak\n' + recoveryEnd + "1");
  const { rows: pasted } = parseManualScanDraft(copied, "2nd");
  const fields = ({ busNumber, reason, assignedTo, category, repair }) => [busNumber, reason, assignedTo, category, repair];
  assert.deepEqual(reviewManualDraftRows(pasted, fleet).map(fields), [
    ["90011", "Edited\nABS warning | reported on paper", "Example Mobile Repair", "Cooling System", "Coolant leak"],
  ]);
  assert.equal(copyableRecoveryRows(reviewed.map(row => ({ ...row, selected: false }))), "");
});

test("recovery copy and paste retain blank cells without shifting the other fields", () => {
  const fleet = [{ id: "fixture-11", n: "90011" }, { id: "fixture-17", n: "90017" }, { id: "fixture-24", n: "90024" }];
  const seed = parseManualScanDraft("90011 | ABS warning\n90017 | Other reported issue\n90024 | Retest", "1st");
  const reviewed = reviewScannedRows(seed.rows, fleet);
  Object.assign(reviewed[0], { category: "Brakes", repair: "Brake inspection" });
  Object.assign(reviewed[1], { category: "", repair: "" });
  Object.assign(reviewed[2], { reason: "", category: "Cooling System", repair: "" });
  const cells = copyableRecoveryRows(reviewed).split("\n");
  assert.deepEqual(cells, [
    recoveryHeader,
    "90011\tABS warning\t\tBrakes\tBrake inspection",
    "90017\tOther reported issue\t\t\t",
    "90024\t\t\tCooling System\t",
    recoveryEnd + "3",
  ]);
  const { rows } = parseManualScanDraft(cells.join("\r\n"), "1st");
  const pasted = reviewManualDraftRows(rows, fleet);
  assert.deepEqual(pasted.map(({ reason, assignedTo, category, repair }) => [reason, assignedTo, category, repair]), [
    ["ABS warning", "", "Brakes", "Brake inspection"],
    ["Other reported issue", "", "", ""],
    ["", "", "Cooling System", ""],
  ]);
  assert.match(parseManualScanDraft("90011\tSynthetic note\t\tCooling System\tABS warning", "1st").problem, /Line 1/);
  assert.equal(parseManualScanDraft("90024\t\t\tCooling System", "1st").rows[0].repair, "");
});

test("blank reviewed fields round-trip, while a framed row missing cells is rejected", () => {
  const fleet = [{ id: "fixture-11", n: "90011" }];
  const complete = recoveryHeader + "\n90011\t\t\t\t\n" + recoveryEnd + "1";
  for (const copied of [clipboardHeader + "\n90011", complete]) {
    const { rows } = parseManualScanDraft(copied, "1st");
    const reviewed = reviewManualDraftRows(rows, fleet);
    assert.deepEqual([reviewed[0].reason, reviewed[0].category, reviewed[0].repair], ["", "", ""]);
    assert.equal(copyableRecoveryRows(reviewed), complete);
  }
  for (const row of ["90011", "90011\tBrake note", "90011\tBrake note\tMechanic\tBrakes"]) {
    assert.match(parseManualScanDraft([recoveryHeader, row, recoveryEnd + "1"].join("\n"), "1st").problem,
      /copied draft is incomplete/i);
  }
});

test("a long recovery copy pastes intact and rejects truncated or missing rows", () => {
  const fleet = [{ id: "fixture-11", n: "90011" }, { id: "fixture-17", n: "90017" }];
  const note = "A long synthetic explanation. ".repeat(1_200) + "Last sentence.";
  const { rows } = parseManualScanDraft("90011 | " + note + "\n90017 | End of notes", "1st");
  const copied = copyableRecoveryRows(reviewManualDraftRows(rows, fleet));
  assert.ok(copied.length > 32_000);
  const lines = copied.split("\n");
  const { rows: pasted } = parseManualScanDraft(copied, "1st");
  assert.deepEqual(pasted.map(row => row.reason), [note, "End of notes"]);
  for (const incomplete of [
    copied.slice(0, 32_000),
    lines.slice(0, -1).join("\n"),
    [lines[0], lines[1], lines[3]].join("\n"),
    copied + "\n90017\tExtra row",
  ]) {
    const result = parseManualScanDraft(incomplete, "1st");
    assert.match(result.problem, /copied draft is incomplete/i);
    assert.equal(result.rows, undefined);
  }
});

test("a spreadsheet can pad each framed recovery row by exactly one blank column", () => {
  const first = "90011\tABS warning\t\tBrakes\tBrake inspection";
  const second = "90017\t\t\tCooling System\t";
  const end = recoveryEnd + "2\t\t\t\t";
  const sheetCopy = [recoveryHeader, first + "\t", second + "\t", end].join("\r\n");
  const { rows } = parseManualScanDraft(sheetCopy, "1st");
  assert.deepEqual(rows.map(({ busNumber, reason, category, repair }) => [busNumber, reason, category, repair]), [
    ["90011", "ABS warning", "Brakes", "Brake inspection"],
    ["90017", "", "Cooling System", ""],
  ]);
  for (const extra of ["\tUnexpected field", "\t ", "\t\t"]) {
    assert.equal(parseManualScanDraft([recoveryHeader, first + extra, second + "\t", end].join("\n"), "1st").rows, undefined);
  }
  for (const incomplete of [[recoveryHeader, first + "\t"], [recoveryHeader, first + "\t", end]]) {
    assert.match(parseManualScanDraft(incomplete.join("\n"), "1st").problem, /copied draft is incomplete/i);
  }
  assert.equal(parseManualScanDraft([clipboardHeader, first + "\t"].join("\n"), "1st").rows, undefined);
});

test("copied recovery text is literal in TSV and reversible without changing ordinary pastes", () => {
  const fleet = [{ id: "fixture-11", n: "90011" }];
  const { rows } = parseManualScanDraft("90011 | Synthetic note", "1st");
  const [reviewed] = reviewScannedRows(rows, fleet);
  for (const note of [
    "=1+2", "+1", "-1", "@Example", "＝1", "＋1", "－1", "＠Example", "'=1", '"=1',
    "\u200b=1", " \t=1\r\n+2 ", "Text: =1", "Text: ", "Operator\t=1", "Update\u2028=1\u2029next",
  ]) {
    const copied = copyableRecoveryRows([{ ...reviewed, reason: note, assignedTo: note }]);
    const lines = copied.split(/\r\n|[\r\n\u2028\u2029]/u);
    assert.equal(lines.length, 3);
    const cells = lines[1].split("\t");
    assert.equal(cells.length, 5);
    assert.ok(cells.slice(1, 3).every(cell => cell.startsWith("Text: ")));
    const pasted = parseManualScanDraft(copied, "1st");
    const [restored] = reviewManualDraftRows(pasted.rows, fleet);
    assert.deepEqual([restored.reason, restored.assignedTo], [note, note]);
  }
  const typed = parseManualScanDraft('90011\tText: "already written"\t@Example', "1st");
  assert.equal(typed.rows[0].reason, 'Text: "already written"');
  assert.equal(typed.rows[0].assignedTo, "@Example");
  assert.match(parseManualScanDraft(clipboardHeader + '\n90011\tText: "incomplete', "1st").problem, /Line 2: copied text is incomplete/);
});
