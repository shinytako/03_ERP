import { Worker } from "node:worker_threads";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

function runWorker(filePath: string): Promise<unknown> {
  const workerPath = path.resolve(process.cwd(), "dist/workers/excel-worker.js");

  return new Promise((resolve, reject) => {
    const worker = new Worker(workerPath, { workerData: { filePath } });
    const timer = setTimeout(() => {
      void worker.terminate();
      reject(new Error("worker timeout"));
    }, 30_000);

    worker.on("message", (message) => {
      clearTimeout(timer);
      resolve(message);
    });
    worker.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    worker.on("exit", (code) => {
      if (code !== 0) {
        clearTimeout(timer);
        reject(new Error(`worker exited with code ${code}`));
      }
    });
  });
}

export async function POST() {
  const filePath = path.resolve(process.cwd(), "fixtures/sample.xlsx");
  try {
    const result = await runWorker(filePath);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
