import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "../db/tx.ts";
import { uuidv7 } from "../ids.ts";

export async function record(
  tx: TenantTx,
  context: TenantContext,
  input: {
    action: string;
    entity: string;
    entityId?: string | null;
    reason?: string | null;
    metadata?: Record<string, unknown> | null;
    branchId?: string | null;
  },
): Promise<void> {
  await tx.execute(sql`
    insert into audit_logs (
      id, tenant_id, actor_user_id, branch_id, action, entity, entity_id, reason, metadata, created_at
    ) values (
      ${uuidv7()}::uuid,
      ${context.tenantId}::uuid,
      ${context.userId}::uuid,
      ${input.branchId ?? context.branchId ?? null}::uuid,
      ${input.action},
      ${input.entity},
      ${input.entityId ?? null}::uuid,
      ${input.reason ?? null},
      ${input.metadata ? JSON.stringify(input.metadata) : null}::jsonb,
      now()
    )
  `);
}

export const AuditService = { record };
