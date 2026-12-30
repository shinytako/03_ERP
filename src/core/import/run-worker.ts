import path from "node:path";
import { Worker } from "node:worker_threads";
import { AppError } from "../http/errors.ts";
import { IMPORT_MAX_WORKERS, IMPORT_WORKER_TIMEOUT_MS } from "./limits.ts";
import type { WorkerResult } from "./types.ts";

let activeWorkers = 0;

export function importWorkerPath(): string {
  return path.join(/* turbopackIgnore: true */ process.cwd(), "dist", "import-worker.js");
}

export function activeImportWorkers(): number {
  return activeWorkers;
}

export async function runImportWorker(
  bytes: Buffer,
  options: { hangForTest?: boolean } = {},
): Promise<WorkerResult> {
  if (activeWorkers >= IMPORT_MAX_WORKERS) {
    throw new AppError(503, "unavailable", "Hay demasiadas importaciones en curso. Reintenta en un momento.");
  }
  activeWorkers += 1;
  const worker = new Worker(/* turbopackIgnore: true */ importWorkerPath(), {
    workerData: { bytes, hangForTest: options.hangForTest === true },
  });

  try {
    const result = await new Promise<WorkerResult>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        void worker.terminate();
        reject(new AppError(400, "bad_request", "La importación tardó demasiado y se rechazó completa."));
      }, IMPORT_WORKER_TIMEOUT_MS);

      worker.once("message", (message: WorkerResult) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(message);
      });
      worker.once("error", (error) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        reject(error);
      });
      worker.once("exit", (code) => {
        if (settled) {
          return;
        }
        if (code !== 0) {
          settled = true;
          clearTimeout(timer);
          reject(new AppError(400, "bad_request", "No se pudo leer el archivo."));
        }
      });
    });
    return result;
  } finally {
    activeWorkers -= 1;
    await worker.terminate();
  }
}
