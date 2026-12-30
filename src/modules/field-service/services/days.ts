import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { MoneyService, type MoneyValue } from "@/core/money/service";
import { NO_DAYS_MESSAGE, OCCURRED_WINDOW_DAYS } from "../manifest";
import { isPositive, ONE_DAY, quantityFromDb, ZERO } from "../values";
import { requireFieldServiceActive, uuidList } from "./access";
import { findPartyName } from "./lines";

export type DaySummary = {
  /** Suma de los saldos sin vencer. */
  available: string;
  /** Vencimiento más próximo con saldo. */
  nextExpiry: string | null;
  /** Suma de los saldos vencidos: se muestran aparte y no se usan. */
  expired: string;
};

export type DayPartyItem = DaySummary & { id: string; partyId: string; partyName: string | null };

type BalanceRow = {
  load_id: string;
  party_id: string;
  expires_on: string;
  remaining: string;
  remaining_scale: number;
  usable: boolean;
};

const EMPTY: DaySummary = { available: ZERO.amount, nextExpiry: null, expired: ZERO.amount };

export async function summarizeDays(
  tx: TenantTx,
  context: TenantContext,
  partyIds: string[],
): Promise<(partyId: string) => DaySummary> {
  const rows = await tx.execute<BalanceRow>(sql`
    select load_id, party_id, expires_on::text as expires_on, remaining, remaining_scale,
           expires_on >= (now() at time zone 'America/Mexico_City')::date as usable
    from service_day_balances
    where tenant_id = ${context.tenantId}::uuid and party_id in (${uuidList(partyIds)})
    order by expires_on, load_id
  `);
  const totals = new Map<string, { available: MoneyValue; expired: MoneyValue; next: string | null }>();
  for (const row of rows) {
    const remaining = quantityFromDb(row.remaining, row.remaining_scale);
    const total = totals.get(row.party_id) ?? { available: ZERO, expired: ZERO, next: null };
    if (row.usable) {
      total.available = MoneyService.add(total.available, remaining);
      total.next ??= isPositive(remaining) ? row.expires_on : null;
    } else {
      total.expired = MoneyService.add(total.expired, remaining);
    }
    totals.set(row.party_id, total);
  }
  return (partyId) => {
    const total = totals.get(partyId);
    return total
      ? { available: total.available.amount, nextExpiry: total.next, expired: total.expired.amount }
      : EMPTY;
  };
}

/** Hay saldo para esa fecha del hecho; sin fecha, para alguna permitida por la regla 14. */
export async function hasUsableDays(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
  occurredAt?: string,
): Promise<boolean> {
  const since = occurredAt
    ? sql`${occurredAt}::timestamptz`
    : sql`now() - make_interval(days => ${OCCURRED_WINDOW_DAYS}::int)`;
  const rows = await tx.execute<{ remaining: string; remaining_scale: number }>(sql`
    select remaining, remaining_scale
    from service_day_balances
    where tenant_id = ${context.tenantId}::uuid
      and party_id = ${partyId}::uuid
      and expires_on >= ((${since}) at time zone 'America/Mexico_City')::date
  `);
  return rows.some((row) => isPositive(quantityFromDb(row.remaining, row.remaining_scale)));
}

async function writeBalance(
  tx: TenantTx,
  context: TenantContext,
  loadId: string,
  remaining: MoneyValue,
): Promise<void> {
  await tx.execute(sql`
    update service_day_balances
    set remaining = ${remaining.amount}::numeric, remaining_scale = ${remaining.writtenScale},
        updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and load_id = ${loadId}::uuid
  `);
}

async function insertLedger(
  tx: TenantTx,
  context: TenantContext,
  entry: {
    partyId: string;
    loadId: string;
    reportId: string | null;
    entryType: "carga" | "consumo" | "devolucion" | "anulacion";
    days: MoneyValue;
    remainingAfter: MoneyValue;
  },
): Promise<void> {
  await tx.execute(sql`
    insert into service_day_ledger (
      id, tenant_id, party_id, load_id, report_id, entry_type, days, days_scale,
      remaining_after, remaining_after_scale, created_by, created_at
    ) values (
      uuidv7(), ${context.tenantId}::uuid, ${entry.partyId}::uuid, ${entry.loadId}::uuid,
      ${entry.reportId}::uuid, ${entry.entryType}, ${entry.days.amount}::numeric,
      ${entry.days.writtenScale}, ${entry.remainingAfter.amount}::numeric,
      ${entry.remainingAfter.writtenScale}, ${context.userId}::uuid, clock_timestamp()
    )
  `);
}

async function lockBalance(
  tx: TenantTx,
  context: TenantContext,
  loadId: string,
): Promise<{ partyId: string; remaining: MoneyValue }> {
  const rows = await tx.execute<BalanceRow>(sql`
    select party_id, remaining, remaining_scale
    from service_day_balances
    where tenant_id = ${context.tenantId}::uuid and load_id = ${loadId}::uuid
    for update
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(500, "internal", "La carga confirmada no tiene saldo.");
  }
  return { partyId: row.party_id, remaining: quantityFromDb(row.remaining, row.remaining_scale) };
}

/** Nace el saldo de una carga recién confirmada. */
export async function openBalance(
  tx: TenantTx,
  context: TenantContext,
  load: { id: string; partyId: string; expiresOn: string; days: MoneyValue },
): Promise<void> {
  await tx.execute(sql`
    insert into service_day_balances (
      load_id, tenant_id, party_id, expires_on, remaining, remaining_scale,
      created_by, created_at, updated_by, updated_at
    ) values (
      ${load.id}::uuid, ${context.tenantId}::uuid, ${load.partyId}::uuid, ${load.expiresOn}::date,
      ${load.days.amount}::numeric, ${load.days.writtenScale},
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  await insertLedger(tx, context, {
    partyId: load.partyId,
    loadId: load.id,
    reportId: null,
    entryType: "carga",
    days: load.days,
    remainingAfter: load.days,
  });
}

/** Deja en cero el saldo de una carga sin días usados (regla 26). */
export async function closeBalance(
  tx: TenantTx,
  context: TenantContext,
  load: { id: string; days: MoneyValue },
): Promise<void> {
  const balance = await lockBalance(tx, context, load.id);
  if (MoneyService.compare(balance.remaining, load.days) !== 0) {
    throw new AppError(
      409,
      "conflict",
      "La carga tiene días usados. Anula primero los reportes que los usaron.",
    );
  }
  await writeBalance(tx, context, load.id, ZERO);
  await insertLedger(tx, context, {
    partyId: balance.partyId,
    loadId: load.id,
    reportId: null,
    entryType: "anulacion",
    days: load.days,
    remainingAfter: ZERO,
  });
}

/** Descuenta 1 día de la carga vigente en la fecha del hecho que vence primero (reglas 23 y 24). */
export async function consumeDay(
  tx: TenantTx,
  context: TenantContext,
  input: { partyId: string; reportId: string; occurredAt: string },
): Promise<{ loadId: string; loadFolio: string }> {
  // Orden de bloqueo fijo: vencimiento y luego carga (SPEC §3.7).
  const rows = await tx.execute<BalanceRow & { folio: string; confirmed_order: string }>(sql`
    select b.load_id, b.expires_on::text as expires_on, b.remaining, b.remaining_scale, l.folio,
           to_char(l.confirmed_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') as confirmed_order
    from service_day_balances b
    join service_day_loads l on l.id = b.load_id
    where b.tenant_id = ${context.tenantId}::uuid
      and b.party_id = ${input.partyId}::uuid
      and b.expires_on >= (${input.occurredAt}::timestamptz at time zone 'America/Mexico_City')::date
    order by b.expires_on, b.load_id
    for update of b
  `);
  const orderOf = (row: (typeof rows)[number]) => `${row.expires_on} ${row.confirmed_order}`;
  const chosen = rows
    .filter((row) => isPositive(quantityFromDb(row.remaining, row.remaining_scale)))
    .sort((a, b) => (orderOf(a) < orderOf(b) ? -1 : orderOf(a) > orderOf(b) ? 1 : 0))[0];
  if (!chosen) {
    throw new AppError(409, "conflict", NO_DAYS_MESSAGE);
  }
  const remaining = MoneyService.subtract(
    quantityFromDb(chosen.remaining, chosen.remaining_scale),
    ONE_DAY,
  );
  await writeBalance(tx, context, chosen.load_id, remaining);
  await insertLedger(tx, context, {
    partyId: input.partyId,
    loadId: chosen.load_id,
    reportId: input.reportId,
    entryType: "consumo",
    days: ONE_DAY,
    remainingAfter: remaining,
  });
  return { loadId: chosen.load_id, loadFolio: chosen.folio };
}

/** Regresa el día a la carga de la que salió, aunque ya haya vencido (regla 17). */
export async function returnDay(
  tx: TenantTx,
  context: TenantContext,
  reportId: string,
): Promise<{ loadId: string }> {
  const rows = await tx.execute<{ load_id: string; days: string; days_scale: number }>(sql`
    select load_id, days, days_scale from service_day_ledger
    where tenant_id = ${context.tenantId}::uuid
      and report_id = ${reportId}::uuid
      and entry_type = 'consumo'
  `);
  const used = rows[0];
  if (!used) {
    throw new AppError(500, "internal", "El reporte confirmado no tiene un día descontado.");
  }
  const days = quantityFromDb(used.days, used.days_scale);
  const balance = await lockBalance(tx, context, used.load_id);
  const remaining = MoneyService.add(balance.remaining, days);
  await writeBalance(tx, context, used.load_id, remaining);
  await insertLedger(tx, context, {
    partyId: balance.partyId,
    loadId: used.load_id,
    reportId,
    entryType: "devolucion",
    days,
    remainingAfter: remaining,
  });
  return { loadId: used.load_id };
}

/** Un renglón por tercero con cargas. El saldo es de toda la empresa, no por sucursal. */
export async function listDayParties(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string; confirmedOnly?: boolean },
): Promise<{ items: DayPartyItem[]; next_cursor: string | null }> {
  await requireFieldServiceActive(tx, context);
  const statuses = input.confirmedOnly
    ? sql`('confirmado')`
    : sql`('borrador', 'confirmado', 'anulado')`;
  const rows = await tx.execute<{ party_id: string; party_name: string | null }>(sql`
    select party_id,
           (array_agg(party_name order by confirmed_at desc) filter (where party_name is not null))[1]
             as party_name
    from service_day_loads
    where tenant_id = ${context.tenantId}::uuid
      and status in ${statuses}
      and (${input.cursor ?? null}::uuid is null or party_id > ${input.cursor ?? null}::uuid)
    group by party_id
    order by party_id
    limit ${input.limit + 1}
  `);
  const page = pageOf(
    rows.map((row) => ({ id: row.party_id, partyName: row.party_name })),
    input.limit,
  );
  const summaryOf = await summarizeDays(tx, context, page.items.map((item) => item.id));
  const items: DayPartyItem[] = [];
  for (const item of page.items) {
    items.push({
      id: item.id,
      partyId: item.id,
      partyName: item.partyName ?? (await findPartyName(tx, context, item.id)),
      ...summaryOf(item.id),
    });
  }
  return { items, next_cursor: page.next_cursor };
}
