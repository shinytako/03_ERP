import { jobsSql } from "./client.ts";
import { cleanupIdempotencyKeys } from "./idempotency-cleanup.ts";
import { cleanupOrphanImportObjects } from "./import-cleanup.ts";

async function main(): Promise<void> {
  const sql = jobsSql();
  try {
    const result = await cleanupIdempotencyKeys(sql);
    console.log("Limpieza de llaves de idempotencia terminada.");
    console.log(`Completadas borradas: ${result.completedDeleted}`);
    console.log(`En curso vencidas borradas: ${result.expiredInProgressDeleted}`);
    const objects = await cleanupOrphanImportObjects(sql);
    console.log("Limpieza de objetos de importación terminada.");
    console.log(`Objetos huérfanos borrados: ${objects.deleted}`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
