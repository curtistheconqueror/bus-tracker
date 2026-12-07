import assert from "node:assert/strict";
import { test } from "node:test";
import { startLocalOcrWorker } from "../src/lib/down-sheet/local-ocr-worker.ts";

test("local OCR owns its worker before model load and releases it on failure or abort", async t => {
  const original = globalThis.Worker;
  t.after(() => { globalThis.Worker = original; });
  const workers = new Set();
  const latest = () => [...workers].at(-1);
  let failure;
  class Worker {
    constructor() { workers.add(this); }
    jobs = [];
    terminations = 0;
    terminate() { this.terminations++; }
    postMessage(job) {
      this.jobs.push(job.action);
      queueMicrotask(() => {
        if (job.action === "loadLanguage" && failure === "pending") return;
        const failed = job.action === failure;
        this.onmessage({ data: { jobId: job.jobId, status: failed ? "reject" : "resolve", data: {} } });
      });
    }
  }
  globalThis.Worker = Worker;
  for (const action of ["load", "loadLanguage", "initialize"]) {
    failure = action;
    await assert.rejects(startLocalOcrWorker("/offline/", new AbortController().signal), /job failed/);
    assert.equal(latest().terminations, 1);
    assert.equal(latest().jobs.at(-1), action);
  }
  failure = "pending";
  const ctrl = new AbortController();
  const startup = startLocalOcrWorker("/offline/", ctrl.signal);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(latest().jobs.at(-1), "loadLanguage");
  ctrl.abort();
  await assert.rejects(startup, { name: "AbortError" });
  assert.equal(latest().terminations, 1);

  failure = null;
  const reader = await startLocalOcrWorker("/offline/", new AbortController().signal);
  await reader.setMode("7");
  assert.equal(await reader.recognize({ toBlob: next => next(new Blob(["synthetic"])) }), "");
  reader.terminate();
  reader.terminate();
  assert.equal(latest().terminations, 1);
  assert.deepEqual(latest().jobs, ["load", "loadLanguage", "initialize", "setParameters", "recognize"]);
});
