import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "../db/tx.ts";
import { pageOf } from "../http/pagination.ts";

export type AuditLogItem = {
  id: string;
  actorUserId: string;
  branchId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  reason: string | null;
  metadata: unknown;
  createdAt: string;
};

type AuditRow = {
  id: string;
  actor_user_id: string;
  branch_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  reason: string | null;
  metadata: unknown;
  created_at: Date | string;
};

function mapAudit(row: AuditRow): AuditLogItem {
  return {
    id: row.id,
    actorUserId: row.actor_user_id,
    branchId: row.branch_id,
    action: row.action,
    entity: row.entity,
    entityId: row.entity_id,
    reason: row.reason,
    metadata: row.metadata,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function listAuditLogs(
  tx: TenantTx,
  context: TenantContext,
  input: {
    limit: number;
    cursor?: string;
    from?: string;
    to?: string;
    actorUserId?: string;
    entity?: string;
    action?: string;
  },
): Promise<{ items: AuditLogItem[]; next_cursor: string | null }> {
  const rows = await tx.execute<AuditRow>(sql`
    select id, actor_user_id, branch_id, action, entity, entity_id, reason, metadata, created_at
    from audit_logs
    where tenant_id = ${context.tenantId}::uuid
      and (${input.cursor ?? null}::uuid is null or id < ${input.cursor ?? null}::uuid)
      and (${input.from ?? null}::timestamptz is null or created_at >= ${input.from ?? null}::timestamptz)
      and (${input.to ?? null}::timestamptz is null or created_at <= ${input.to ?? null}::timestamptz)
      and (${input.actorUserId ?? null}::uuid is null or actor_user_id = ${input.actorUserId ?? null}::uuid)
      and (${input.entity ?? null}::text is null or entity = ${input.entity ?? null})
      and (${input.action ?? null}::text is null or action = ${input.action ?? null})
    order by id desc
    limit ${input.limit + 1}
  `);
  return pageOf(rows.map(mapAudit), input.limit);
}
