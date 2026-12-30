import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

function loadEnvFile(fileName: string): void {
  const filePath = path.join(process.cwd(), fileName);
  try {
    const text = readFileSync(filePath, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        continue;
      }
      const eq = trimmed.indexOf("=");
      if (eq === -1) {
        continue;
      }
      const key = trimmed.slice(0, eq);
      const value = trimmed.slice(eq + 1);
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  } catch {
    // El archivo local puede no existir en todos los entornos.
  }
}

loadEnvFile(".env.local");

const workerFile = path.join(process.cwd(), "dist", "import-worker.js");
if (!existsSync(workerFile)) {
  const built = spawnSync(process.execPath, ["scripts/build-import-worker.mjs"], {
    cwd: process.cwd(),
    stdio: "inherit",
  });
  if (built.status !== 0) {
    throw new Error("No se pudo compilar el worker de importación.");
  }
}
