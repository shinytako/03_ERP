import type postgres from "postgres";
import { logger } from "../core/log/logger.ts";
import { deleteImportObject, listImportObjects } from "../core/import/storage.ts";

type JobsSql = ReturnType<typeof postgres>;

const ORPHAN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export async function cleanupOrphanImportObjects(sql: JobsSql): Promise<{ deleted: number }> {
  const role = await sql<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean }[]>`
    select current_user, rolsuper, rolbypassrls
    from pg_roles
    where rolname = current_user
  `;
  const current = role[0];
  if (!current || current.current_user !== "erp_jobs" || current.rolsuper || !current.rolbypassrls) {
    throw new Error("El trabajo de limpieza exige el rol de trabajos.");
  }

  const kept = await sql<{ object_key: string }[]>`
    select object_key
    from import_files
    where status = 'completed'
  `;
  const keptKeys = new Set(kept.map((row) => row.object_key));
  const cutoff = Date.now() - ORPHAN_MAX_AGE_MS;
  const objects = await listImportObjects();

  let deleted = 0;
  for (const object of objects) {
    if (keptKeys.has(object.key)) {
      continue;
    }
    if (!object.lastModified || object.lastModified.getTime() > cutoff) {
      continue;
    }
    await deleteImportObject(object.key);
    deleted += 1;
  }

  await sql`
    update import_files
    set status = 'failed', updated_at = now()
    where status <> 'completed'
      and created_at <= now() - interval '1 day'
  `;

  logger.info({ deleted }, "import_object_cleanup");
  return { deleted };
}
