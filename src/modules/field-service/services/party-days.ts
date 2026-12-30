import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { pageOf } from "@/core/http/pagination";
import { PartnersService } from "@/modules/partners/public";
import { isoOf, quantityFromDb } from "../values";
import { requireFieldServiceActive } from "./access";
import { readPartyLoads, type DayLoadRecord } from "./day-loads";
import { summarizeDays, type DaySummary } from "./days";

export type DayLedgerItem = {
  id: string;
  createdAt: string;
  entryType: string;
  days: string;
  remainingAfter: string;
  loadFolio: string | null;
  reportFolio: string | null;
};

export type PartyDaysRecord = DaySummary & {
  partyId: string;
  partyName: string | null;
  loads: DayLoadRecord[];
  ledger: { items: DayLedgerItem[]; next_cursor: string | null };
};

export async function getPartyDays(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
  input: { limit: number; cursor?: string },
): Promise<PartyDaysRecord> {
  await requireFieldServiceActive(tx, context);
  const loads = await readPartyLoads(tx, context, partyId);
  let partyName = loads.find((load) => load.status === "confirmado")?.partyName ?? null;
  if (loads.length === 0) {
    // Sin cargas, solo se abre un tercero confirmado de la empresa.
    partyName = (await PartnersService.getActiveParty(tx, context, partyId)).displayName;
  }
  const rows = await tx.execute<{
    id: string;
    created_at: Date | string;
    entry_type: string;
    days: string;
    days_scale: number;
    remaining_after: string;
    remaining_after_scale: number;
    load_folio: string | null;
    report_folio: string | null;
  }>(sql`
    select e.id, e.created_at, e.entry_type, e.days, e.days_scale,
           e.remaining_after, e.remaining_after_scale, l.folio as load_folio, r.folio as report_folio
    from service_day_ledger e
    join service_day_loads l on l.id = e.load_id
    left join service_reports r on r.id = e.report_id
    where e.tenant_id = ${context.tenantId}::uuid
      and e.party_id = ${partyId}::uuid
      and (${input.cursor ?? null}::uuid is null or e.id < ${input.cursor ?? null}::uuid)
    order by e.id desc
    limit ${input.limit + 1}
  `);
  const summaryOf = await summarizeDays(tx, context, [partyId]);
  return {
    partyId,
    partyName: partyName ?? loads.find((load) => load.partyName)?.partyName ?? null,
    ...summaryOf(partyId),
    loads,
    ledger: pageOf(
      rows.map((row) => ({
        id: row.id,
        createdAt: isoOf(row.created_at),
        entryType: row.entry_type,
        days: quantityFromDb(row.days, row.days_scale).amount,
        remainingAfter: quantityFromDb(row.remaining_after, row.remaining_after_scale).amount,
        loadFolio: row.load_folio,
        reportFolio: row.report_folio,
      })),
      input.limit,
    ),
  };
}
