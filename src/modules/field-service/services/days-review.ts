import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { uuidv7 } from "@/core/ids";
import { REVIEW_MONTHS } from "../manifest";
import { isoOf } from "../values";
import { lockTenantKey, requireFieldServiceActive } from "./access";
import { listDayParties, type DayPartyItem } from "./days";

export type DaysReview = {
  due: boolean;
  /** Última revisión o, si no hay, primera carga confirmada. */
  countedFrom: string | null;
  items: DayPartyItem[];
  next_cursor: string | null;
};

async function reviewState(
  tx: TenantTx,
  context: TenantContext,
): Promise<{ due: boolean; countedFrom: string | null }> {
  const rows = await tx.execute<{ counted_from: Date | string | null; due: boolean | null }>(sql`
    select s.counted_from,
           now() at time zone 'America/Mexico_City'
             >= (s.counted_from at time zone 'America/Mexico_City')
                + make_interval(months => ${REVIEW_MONTHS}::int) as due
    from (
      select coalesce(
        (select max(reviewed_at) from service_day_reviews
          where tenant_id = ${context.tenantId}::uuid),
        (select min(confirmed_at) from service_day_loads
          where tenant_id = ${context.tenantId}::uuid and status = 'confirmado')
      ) as counted_from
    ) s
  `);
  const row = rows[0];
  return {
    due: row?.due === true,
    countedFrom: row?.counted_from ? isoOf(row.counted_from) : null,
  };
}

/** El aviso solo consulta saldos: no aparta días ni crea órdenes (regla 27). */
export async function getDaysReview(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<DaysReview> {
  await requireFieldServiceActive(tx, context);
  const state = await reviewState(tx, context);
  if (!state.due) {
    return { ...state, items: [], next_cursor: null };
  }
  return { ...state, ...(await listDayParties(tx, context, { ...input, confirmedOnly: true })) };
}

export async function markDaysReviewed(
  tx: TenantTx,
  context: TenantContext,
): Promise<DaysReview> {
  await requireFieldServiceActive(tx, context);
  // Dos clics simultáneos dejan una sola revisión.
  await lockTenantKey(tx, context, "days_review");
  if (!(await reviewState(tx, context)).due) {
    throw new AppError(409, "conflict", "No hay un aviso trimestral pendiente.");
  }
  const id = uuidv7();
  await tx.execute(sql`
    insert into service_day_reviews (id, tenant_id, reviewed_at, created_by, created_at)
    values (${id}::uuid, ${context.tenantId}::uuid, now(), ${context.userId}::uuid, now())
  `);
  await AuditService.record(tx, context, {
    action: "service_day_review.created",
    entity: "service_day_review",
    entityId: id,
  });
  return { ...(await reviewState(tx, context)), items: [], next_cursor: null };
}
