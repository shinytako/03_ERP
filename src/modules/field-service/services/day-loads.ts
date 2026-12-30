import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { FolioService } from "@/core/folios/issue";
import { AppError } from "@/core/http/errors";
import { uuidv7 } from "@/core/ids";
import { PartnersService } from "@/modules/partners/public";
import { FIELD_SERVICE_DOCUMENT_TYPES } from "../manifest";
import {
  acceptDays,
  isoOf,
  optionalText,
  quantityFromDb,
  requireDate,
  requireMotive,
} from "../values";
import { requireDocumentBranch, requireFieldServiceActive } from "./access";
import { closeBalance, openBalance } from "./days";
import { findPartyName } from "./lines";

export type DayLoadInput = {
  partyId: string;
  days: string;
  expiresOn: string;
  reference?: string | null;
};

export type DayLoadRecord = {
  id: string;
  branchId: string;
  partyId: string;
  partyName: string | null;
  days: string;
  /** Nulo mientras la carga no se ha confirmado. */
  remaining: string | null;
  expiresOn: string;
  expired: boolean;
  reference: string | null;
  status: string;
  folio: string | null;
  confirmedAt: string | null;
};

type LoadRow = {
  id: string;
  branch_id: string;
  party_id: string;
  party_name: string | null;
  days: string;
  days_scale: number;
  remaining: string | null;
  remaining_scale: number | null;
  expires_on: string;
  expired: boolean;
  reference: string | null;
  status: string;
  folio: string | null;
  confirmed_at: Date | string | null;
};

const LOAD_COLUMNS = sql`
  l.id, l.branch_id, l.party_id, l.party_name, l.days, l.days_scale,
  b.remaining, b.remaining_scale, l.expires_on::text as expires_on,
  l.expires_on < (now() at time zone 'America/Mexico_City')::date as expired,
  l.reference, l.status, l.folio, l.confirmed_at
`;

async function mapLoad(
  tx: TenantTx,
  context: TenantContext,
  row: LoadRow,
): Promise<DayLoadRecord> {
  return {
    id: row.id,
    branchId: row.branch_id,
    partyId: row.party_id,
    partyName: row.party_name ?? (await findPartyName(tx, context, row.party_id)),
    days: quantityFromDb(row.days, row.days_scale).amount,
    remaining:
      row.remaining === null || row.remaining_scale === null
        ? null
        : quantityFromDb(row.remaining, row.remaining_scale).amount,
    expiresOn: row.expires_on,
    expired: row.expired,
    reference: row.reference,
    status: row.status,
    folio: row.folio,
    confirmedAt: row.confirmed_at === null ? null : isoOf(row.confirmed_at),
  };
}

async function loadRow(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  lock = false,
): Promise<LoadRow> {
  if (lock) {
    await tx.execute(sql`
      select id from service_day_loads
      where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
      for update
    `);
  }
  const rows = await tx.execute<LoadRow>(sql`
    select ${LOAD_COLUMNS}
    from service_day_loads l
    left join service_day_balances b on b.load_id = l.id
    where l.tenant_id = ${context.tenantId}::uuid and l.id = ${id}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "La carga de días no existe.");
  }
  return row;
}

/** Cargas de un tercero, la más reciente primero. */
export async function readPartyLoads(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
): Promise<DayLoadRecord[]> {
  const rows = await tx.execute<LoadRow>(sql`
    select ${LOAD_COLUMNS}
    from service_day_loads l
    left join service_day_balances b on b.load_id = l.id
    where l.tenant_id = ${context.tenantId}::uuid and l.party_id = ${partyId}::uuid
    order by l.id desc
  `);
  const loads: DayLoadRecord[] = [];
  for (const row of rows) {
    loads.push(await mapLoad(tx, context, row));
  }
  return loads;
}

export async function getDayLoad(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<DayLoadRecord> {
  await requireFieldServiceActive(tx, context);
  return mapLoad(tx, context, await loadRow(tx, context, id));
}

async function requireNotExpired(tx: TenantTx, expiresOn: string): Promise<void> {
  const rows = await tx.execute<{ expired: boolean }>(sql`
    select ${expiresOn}::date < (now() at time zone 'America/Mexico_City')::date as expired
  `);
  if (rows[0]?.expired) {
    throw new AppError(400, "bad_request", "El vencimiento ya pasó.");
  }
}

async function prepareLoad(tx: TenantTx, context: TenantContext, input: DayLoadInput) {
  const party = await PartnersService.getActiveParty(tx, context, input.partyId);
  const days = acceptDays(input.days);
  const expiresOn = requireDate(input.expiresOn);
  await requireNotExpired(tx, expiresOn);
  return { partyId: party.id, days, expiresOn, reference: optionalText(input.reference) };
}

export async function createDayLoad(
  tx: TenantTx,
  context: TenantContext,
  input: DayLoadInput,
): Promise<DayLoadRecord> {
  await requireFieldServiceActive(tx, context);
  const load = await prepareLoad(tx, context, input);
  const id = uuidv7();
  await tx.execute(sql`
    insert into service_day_loads (
      id, tenant_id, branch_id, party_id, days, days_scale, expires_on, reference, status,
      created_by, created_at, updated_by, updated_at
    ) values (
      ${id}::uuid, ${context.tenantId}::uuid, ${context.branchId ?? null}::uuid,
      ${load.partyId}::uuid, ${load.days.amount}::numeric, ${load.days.writtenScale},
      ${load.expiresOn}::date, ${load.reference}, 'borrador',
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  await AuditService.record(tx, context, {
    action: "service_day_load.created",
    entity: "service_day_load",
    entityId: id,
    metadata: { partyId: load.partyId, days: load.days.amount, expiresOn: load.expiresOn },
  });
  return getDayLoad(tx, context, id);
}

async function lockDraft(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  verb: string,
): Promise<LoadRow> {
  await requireFieldServiceActive(tx, context);
  const current = await loadRow(tx, context, id, true);
  requireDocumentBranch(context, current.branch_id);
  if (current.status !== "borrador") {
    throw new AppError(409, "conflict", `Solo un borrador se puede ${verb}.`);
  }
  return current;
}

export async function updateDraftDayLoad(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: DayLoadInput,
): Promise<DayLoadRecord> {
  await lockDraft(tx, context, id, "editar");
  const load = await prepareLoad(tx, context, input);
  await tx.execute(sql`
    update service_day_loads
    set party_id = ${load.partyId}::uuid, days = ${load.days.amount}::numeric,
        days_scale = ${load.days.writtenScale}, expires_on = ${load.expiresOn}::date,
        reference = ${load.reference}, updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "service_day_load.updated",
    entity: "service_day_load",
    entityId: id,
    metadata: { partyId: load.partyId, days: load.days.amount, expiresOn: load.expiresOn },
  });
  return getDayLoad(tx, context, id);
}

export async function confirmDayLoad(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<DayLoadRecord> {
  const current = await lockDraft(tx, context, id, "confirmar");
  const party = await PartnersService.getActiveParty(tx, context, current.party_id);
  await requireNotExpired(tx, current.expires_on);
  const days = quantityFromDb(current.days, current.days_scale);
  // La serie se bloquea al final (000A §5 punto 5).
  const { folio } = await FolioService.issue(tx, context, {
    documentType: FIELD_SERVICE_DOCUMENT_TYPES.dayLoad,
  });
  await tx.execute(sql`
    update service_day_loads
    set status = 'confirmado', party_name = ${party.displayName}, folio = ${folio},
        confirmed_at = clock_timestamp(), updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await openBalance(tx, context, {
    id,
    partyId: current.party_id,
    expiresOn: current.expires_on,
    days,
  });
  await AuditService.record(tx, context, {
    action: "service_day_load.confirmed",
    entity: "service_day_load",
    entityId: id,
    metadata: { previousStatus: "borrador", status: "confirmado", folio, days: days.amount },
  });
  return getDayLoad(tx, context, id);
}

export async function discardDayLoad(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<DayLoadRecord> {
  await lockDraft(tx, context, id, "descartar");
  await tx.execute(sql`
    update service_day_loads
    set status = 'descartado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "service_day_load.discarded",
    entity: "service_day_load",
    entityId: id,
  });
  return getDayLoad(tx, context, id);
}

export async function voidDayLoad(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  reason: string,
): Promise<DayLoadRecord> {
  await requireFieldServiceActive(tx, context);
  const motive = requireMotive(reason);
  const current = await loadRow(tx, context, id, true);
  requireDocumentBranch(context, current.branch_id);
  if (current.status !== "confirmado") {
    throw new AppError(409, "conflict", "Solo una carga confirmada se puede anular.");
  }
  await closeBalance(tx, context, { id, days: quantityFromDb(current.days, current.days_scale) });
  await tx.execute(sql`select set_config('app.void_reason', ${motive}, true)`);
  await tx.execute(sql`
    update service_day_loads
    set status = 'anulado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "service_day_load.voided",
    entity: "service_day_load",
    entityId: id,
    reason: motive,
    metadata: { folio: current.folio },
  });
  return getDayLoad(tx, context, id);
}
