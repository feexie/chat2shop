// Runs readAndCheck in a web worker. Nothing leaves the browser.
// Docs: https://developer.mozilla.org/docs/Web/API/Web_Workers_API/Using_web_workers

import type { PreviewResult } from "./preview";
import type { ImportRequest } from "./read-and-check";

export async function previewFile(request: ImportRequest): Promise<PreviewResult> {
  // Tests have no web workers.
  if (typeof Worker === "undefined") return (await import("./read-and-check")).readAndCheck(request);

  const worker = new Worker(new URL("./import.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<PreviewResult>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<PreviewResult>) => resolve(data);
      worker.onerror = reject;
      worker.postMessage(request);
    });
  } catch {
    return { ok: false, error: "We could not read this file. Check your connection, reload the page and try again." };
  } finally {
    worker.terminate();
  }
}
