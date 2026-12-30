import { parentPort, workerData } from "node:worker_threads";
import { readSheet } from "read-excel-file/node";

type CellDump = {
  row: number;
  col: number;
  jsType: string;
  value: unknown;
};

async function run(): Promise<void> {
  const filePath = String(workerData.filePath);
  const rows = await readSheet(filePath, {
    parseNumber: (text) => text,
  });

  const cells: CellDump[] = [];
  rows.forEach((row, rowIndex) => {
    row.forEach((value, colIndex) => {
      cells.push({
        row: rowIndex + 1,
        col: colIndex + 1,
        jsType: value === null ? "null" : value instanceof Date ? "Date" : typeof value,
        value: value instanceof Date ? value.toISOString() : value,
      });
    });
  });

  parentPort?.postMessage({ ok: true, cells });
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  parentPort?.postMessage({ ok: false, error: message });
});
