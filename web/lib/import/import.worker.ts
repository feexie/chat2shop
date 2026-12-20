// Web worker: reads and checks a file away from the page, so a slow phone
// stays usable. Started by preview-file.ts, one worker per file.

import { readAndCheck, type ImportRequest } from "./read-and-check";

self.onmessage = async ({ data }: MessageEvent<ImportRequest>) => {
  self.postMessage(await readAndCheck(data));
};
