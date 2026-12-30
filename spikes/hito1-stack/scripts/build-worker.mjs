import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const outDir = path.resolve("dist/workers");
mkdirSync(outDir, { recursive: true });

const result = spawnSync(
  process.execPath,
  [
    path.resolve("node_modules/typescript/bin/tsc"),
    "workers/excel-worker.ts",
    "--outDir",
    outDir,
    "--module",
    "commonjs",
    "--moduleResolution",
    "node",
    "--target",
    "es2022",
    "--skipLibCheck",
    "--esModuleInterop",
    "--strict",
  ],
  { stdio: "inherit" },
);

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log("worker compiled to dist/workers/excel-worker.js");
