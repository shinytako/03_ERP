import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";

const files = [
  "types.ts",
  "limits.ts",
  "cell-text.ts",
  "zip-inspect.ts",
  "parse-xlsx.ts",
  "worker.ts",
];

const sourceDir = path.join(process.cwd(), "src", "core", "import");
const outDir = path.join(process.cwd(), "dist");
await mkdir(outDir, { recursive: true });

for (const file of files) {
  const source = await readFile(path.join(sourceDir, file), "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      esModuleInterop: true,
      strict: true,
    },
    fileName: file,
  });
  const emitted = transpiled.outputText.replaceAll(/from "(\.[^"]+)\.ts"/g, 'from "$1.js"');
  const outName = file === "worker.ts" ? "import-worker.js" : file.replace(/\.ts$/, ".js");
  await writeFile(path.join(outDir, outName), emitted, "utf8");
}

console.log("Worker de importación compilado.");
