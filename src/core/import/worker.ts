import { parentPort, workerData } from "node:worker_threads";
import { inspectXlsxZip } from "./zip-inspect.ts";
import { parseXlsxBuffer } from "./parse-xlsx.ts";
import type { WorkerResult } from "./types.ts";

type WorkerInput = {
  bytes: Uint8Array;
  hangForTest?: boolean;
};

async function run(): Promise<WorkerResult> {
  const input = workerData as WorkerInput;
  if (input.hangForTest) {
    await new Promise(() => undefined);
  }
  const bytes = Buffer.from(input.bytes);
  const zipErrors = await inspectXlsxZip(bytes);
  if (zipErrors.length > 0) {
    return { ok: false, errors: zipErrors, rowCount: 0 };
  }
  return parseXlsxBuffer(bytes);
}

run()
  .then((result) => {
    parentPort?.postMessage(result);
  })
  .catch(() => {
    parentPort?.postMessage({
      ok: false,
      rowCount: 0,
      errors: [{ row: 0, code: "worker_failed", message: "No se pudo leer el archivo." }],
    } satisfies WorkerResult);
  });
