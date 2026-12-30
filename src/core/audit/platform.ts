import { sql } from "drizzle-orm";
import { appDb } from "../db/client.ts";
import { migratorSql } from "../db/client.ts";

export async function recordPlatformAudit(input: {
  action: string;
  tenantId?: string | null;
  login?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  await appDb().execute(sql`
    select platform_audit_insert(
      ${input.action},
      ${input.tenantId ?? null}::uuid,
      ${input.login ?? null},
      ${input.reason ?? null},
      ${input.metadata ? JSON.stringify(input.metadata) : null}::jsonb
    )
  `);
}

export async function recordPlatformAuditAsMigrator(input: {
  action: string;
  tenantId?: string | null;
  login?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  const sqlClient = migratorSql();
  await sqlClient`
    insert into platform_audit_logs (id, action, tenant_id, login, reason, metadata, created_at)
    values (
      ${crypto.randomUUID()}::uuid,
      ${input.action},
      ${input.tenantId ?? null}::uuid,
      ${input.login ?? null},
      ${input.reason ?? null},
      ${input.metadata ? sqlClient.json(JSON.parse(JSON.stringify(input.metadata))) : null},
      now()
    )
  `;
}
