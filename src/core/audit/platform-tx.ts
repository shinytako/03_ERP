import { sql } from "drizzle-orm";
import type { TenantTx } from "../db/tx.ts";

export async function recordPlatformAuditTx(
  tx: TenantTx,
  input: {
    action: string;
    tenantId?: string | null;
    login?: string | null;
    reason?: string | null;
    metadata?: Record<string, unknown> | null;
  },
): Promise<void> {
  await tx.execute(sql`
    select platform_audit_insert(
      ${input.action},
      ${input.tenantId ?? null}::uuid,
      ${input.login ?? null},
      ${input.reason ?? null},
      ${input.metadata ? JSON.stringify(input.metadata) : null}::jsonb
    )
  `);
}
