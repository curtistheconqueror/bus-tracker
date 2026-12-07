import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import type { Plugin } from "vite";

const require = createRequire(import.meta.url);

export function offlineOcrAssets(): Plugin {
  return {
    name: "offline-sheet-ocr-assets",
    async configResolved(config) {
      const directory = resolve(config.publicDir, "offline-sheet-ocr-v1");
      await mkdir(directory, { recursive: true });
      const files = {
        "worker.min.js": "tesseract.js/dist/worker.min.js",
        "worker.min.js.LICENSE.txt": "tesseract.js/dist/worker.min.js.LICENSE.txt",
        "tesseract-core-lstm.wasm.js": "tesseract.js-core/tesseract-core-lstm.wasm.js",
        "eng.traineddata.gz": "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
        "LICENSE": "tesseract.js-core/LICENSE",
      };
      await Promise.all(Object.entries(files).map(([name, dependency]) =>
        copyFile(require.resolve(dependency), resolve(directory, name)),
      ));
    },
  };
}
