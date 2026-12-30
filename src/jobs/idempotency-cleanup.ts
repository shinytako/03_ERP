import type postgres from "postgres";
import { logger } from "../core/log/logger.ts";

type JobsSql = ReturnType<typeof postgres>;

export type IdempotencyCleanupResult = {
  completedDeleted: number;
  expiredInProgressDeleted: number;
};

export async function cleanupIdempotencyKeys(sql: JobsSql): Promise<IdempotencyCleanupResult> {
  const role = await sql<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean }[]>`
    select current_user, rolsuper, rolbypassrls
    from pg_roles
    where rolname = current_user
  `;
  const current = role[0];
  if (!current || current.current_user !== "erp_jobs" || current.rolsuper || !current.rolbypassrls) {
    throw new Error("El trabajo de limpieza exige el rol de trabajos.");
  }

  const completed = await sql`
    delete from idempotency_keys
    where status = 'completed'
      and completed_at is not null
      and completed_at <= now() - interval '30 days'
  `;
  const expired = await sql`
    delete from idempotency_keys
    where status = 'in_progress'
      and lease_until <= now() - interval '1 day'
  `;

  const result = {
    completedDeleted: completed.count,
    expiredInProgressDeleted: expired.count,
  };
  logger.info(result, "idempotency_cleanup");
  return result;
}
