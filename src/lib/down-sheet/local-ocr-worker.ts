import { OEM, type PSM } from "tesseract.js";

type Job = { action: string; jobId: string; status: string; data?: unknown };

/** Own the native worker before initialization. Tesseract 7 can report an
 * initialization error without settling createWorker or releasing its worker.
 * This adapter uses the pinned bundle's job protocol and owns its lifetime. */
export async function startLocalOcrWorker(root: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = new Worker(root + "worker.min.js");
  let nextId = 0;
  let closed = false;
  let pending: { id: string; resolve: (data: unknown) => void; reject: (error: unknown) => void } | null = null;
  const stop = (error: unknown) => {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", abort);
    worker.terminate();
    pending?.reject(error);
    pending = null;
  };
  const abort = () => stop(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  worker.onmessage = ({ data }: MessageEvent<Job>) => {
    if (!pending || pending.id !== data.jobId || data.status === "progress") return;
    const job = pending;
    pending = null;
    if (data.status === "resolve") job.resolve(data.data);
    else job.reject(new Error("On-device OCR job failed"));
  };
  worker.onerror = () => stop(new Error("On-device OCR worker failed"));
  worker.onmessageerror = () => stop(new Error("On-device OCR response could not be read"));

  const run = (action: string, payload: object) => new Promise<unknown>((resolve, reject) => {
    signal.throwIfAborted();
    if (closed || pending) throw new Error("On-device OCR worker unavailable");
    const id = String(++nextId);
    pending = { id, resolve, reject };
    try {
      worker.postMessage({ workerId: "fleetstep-local-ocr", jobId: id, action, payload });
    } catch (error) {
      stop(error);
    }
  });

  try {
    await run("load", { options: { lstmOnly: true, corePath: root + "tesseract-core-lstm.wasm.js" } });
    await run("loadLanguage", { langs: "eng", options: { langPath: root, cacheMethod: "none", gzip: true, lstmOnly: true } });
    await run("initialize", { langs: "eng", oem: OEM.LSTM_ONLY, config: {} });
  } catch (error) {
    stop(error);
    throw error;
  }

  return {
    async setMode(mode: PSM) {
      await run("setParameters", { params: { tessedit_pageseg_mode: mode } });
    },
    async recognize(canvas: HTMLCanvasElement) {
      signal.throwIfAborted();
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => {
        if (value) resolve(value);
        else reject(new Error("Photo could not be encoded"));
      }));
      const image = new Uint8Array(await blob.arrayBuffer());
      const data = await run("recognize", { image, options: {}, output: { text: false, tsv: true } }) as { tsv?: string };
      return data.tsv ?? "";
    },
    terminate() {
      stop(new Error("On-device OCR worker closed"));
    },
  };
}

export type LocalOcrWorker = Awaited<ReturnType<typeof startLocalOcrWorker>>;
