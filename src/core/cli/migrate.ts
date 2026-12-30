import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Falta la variable de entorno ${name}.`);
  }
  return value;
}

async function applySql(url: string, filePath: string): Promise<void> {
  const sql = postgres(url, { prepare: false, max: 1 });
  try {
    const text = await readFile(filePath, "utf8");
    await sql.unsafe(text);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function main(): Promise<void> {
  const superUrl = required("DATABASE_URL_SUPER");
  const migratorUrl = required("DATABASE_URL_MIGRATOR");
  const dir = path.join(process.cwd(), "src", "core", "db", "sql");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();

  const roles = files.find((name) => name.startsWith("0000_"));
  if (!roles) {
    throw new Error("No está la migración de roles.");
  }
  await applySql(superUrl, path.join(dir, roles));

  const superSql = postgres(superUrl, { prepare: false, max: 1 });
  try {
    await superSql.unsafe("GRANT CONNECT ON DATABASE erp TO erp_migrator, erp_app, erp_jobs");
    const dbName = (await superSql<{ current_database: string }[]>`select current_database()`)[0]
      ?.current_database;
    if (dbName && dbName !== "erp") {
      await superSql.unsafe(
        `GRANT CONNECT ON DATABASE ${dbName} TO erp_migrator, erp_app, erp_jobs`,
      );
    }
  } finally {
    await superSql.end({ timeout: 5 });
  }

  for (const file of files) {
    if (file.startsWith("0000_")) {
      continue;
    }
    await applySql(migratorUrl, path.join(dir, file));
    console.log(`Aplicada ${file}`);
  }

  const modulesRoot = path.join(process.cwd(), "src", "modules");
  let moduleNames: string[] = [];
  try {
    moduleNames = (await readdir(modulesRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    moduleNames = [];
  }
  for (const moduleName of moduleNames) {
    const sqlDir = path.join(modulesRoot, moduleName, "sql");
    let moduleFiles: string[] = [];
    try {
      moduleFiles = (await readdir(sqlDir)).filter((name) => name.endsWith(".sql")).sort();
    } catch {
      continue;
    }
    for (const file of moduleFiles) {
      await applySql(migratorUrl, path.join(sqlDir, file));
      console.log(`Aplicada ${moduleName}/${file}`);
    }
  }
  console.log("Migraciones aplicadas.");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
