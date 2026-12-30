import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { isUniqueViolation } from "@/core/db/unique";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { uuidv7 } from "@/core/ids";
import { ModuleRegistryService } from "@/core/modules/registry";
import { PARTNERS_MODULE_KEY } from "../manifest";
import { isGenericRfc, resolveCapturedRfc, resolvePartyRfc } from "../rfc";

export type PartyRecord = {
  id: string;
  displayName: string;
  personType: string;
  rfc: string;
  rfcSource: string;
  rfcOrigin: string | null;
  genericRfc: boolean;
  status: string;
};

type PartyRow = {
  id: string;
  display_name: string;
  person_type: string;
  rfc: string;
  rfc_source: string;
  rfc_origin: string | null;
  status: string;
};

function mapParty(row: PartyRow): PartyRecord {
  return {
    id: row.id,
    displayName: row.display_name,
    personType: row.person_type,
    rfc: row.rfc,
    rfcSource: row.rfc_source,
    rfcOrigin: row.rfc_origin,
    genericRfc: row.rfc_source === "generico" || isGenericRfc(row.rfc),
    status: row.status,
  };
}

async function requirePartnersActive(tx: TenantTx, context: TenantContext): Promise<void> {
  if (!(await ModuleRegistryService.isActive(tx, context, PARTNERS_MODULE_KEY))) {
    throw new AppError(403, "forbidden", "Ese módulo no está activo.");
  }
}

async function loadParty(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
): Promise<PartyRow> {
  const rows = await tx.execute<PartyRow>(sql`
    select id, display_name, person_type, rfc, rfc_source, rfc_origin, status
    from parties
    where tenant_id = ${context.tenantId}::uuid and id = ${partyId}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "El tercero no existe.");
  }
  return row;
}

function requireNameAndType(displayName: string, personType: string): {
  displayName: string;
  personType: string;
} {
  const name = displayName.trim();
  if (!name) {
    throw new AppError(400, "bad_request", "El nombre o razón social es obligatorio.");
  }
  if (personType !== "fisica" && personType !== "moral") {
    throw new AppError(400, "bad_request", "El tipo de persona no es válido.");
  }
  return { displayName: name, personType };
}

function duplicateRfcError(): AppError {
  return new AppError(409, "conflict", "Ese RFC ya está capturado en esta empresa.");
}

export async function listParties(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: PartyRecord[]; next_cursor: string | null }> {
  await requirePartnersActive(tx, context);
  const rows = input.cursor
    ? await tx.execute<PartyRow>(sql`
        select id, display_name, person_type, rfc, rfc_source, rfc_origin, status
        from parties
        where tenant_id = ${context.tenantId}::uuid and id > ${input.cursor}::uuid
        order by id
        limit ${input.limit + 1}
      `)
    : await tx.execute<PartyRow>(sql`
        select id, display_name, person_type, rfc, rfc_source, rfc_origin, status
        from parties
        where tenant_id = ${context.tenantId}::uuid
        order by id
        limit ${input.limit + 1}
      `);
  const page = pageOf(
    rows.map((row) => ({ ...mapParty(row), id: row.id })),
    input.limit,
  );
  return page;
}

export async function getParty(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
): Promise<PartyRecord> {
  await requirePartnersActive(tx, context);
  return mapParty(await loadParty(tx, context, partyId));
}

export async function createParty(
  tx: TenantTx,
  context: TenantContext,
  input: {
    displayName: string;
    personType: string;
    rfc?: string | null;
    genericOrigin?: string | null;
  },
): Promise<PartyRecord> {
  await requirePartnersActive(tx, context);
  const fields = requireNameAndType(input.displayName, input.personType);
  const resolved = resolvePartyRfc(input);
  const id = uuidv7();
  try {
    await tx.execute(sql`
      insert into parties (
        id, tenant_id, display_name, person_type, rfc, rfc_source, rfc_origin, status,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${fields.displayName},
        ${fields.personType},
        ${resolved.rfc},
        ${resolved.rfcSource},
        ${resolved.rfcOrigin},
        'borrador',
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
  } catch (error) {
    if (isUniqueViolation(error, "parties_tenant_captured_rfc_uidx")) {
      throw duplicateRfcError();
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "party.created",
    entity: "party",
    entityId: id,
    metadata: { rfc: resolved.rfc, rfcSource: resolved.rfcSource },
  });
  return getParty(tx, context, id);
}

export async function updateDraftParty(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
  input: {
    displayName?: string;
    personType?: string;
    rfc?: string | null;
    genericOrigin?: string | null;
  },
): Promise<PartyRecord> {
  await requirePartnersActive(tx, context);
  const current = await loadParty(tx, context, partyId);
  if (current.status !== "borrador") {
    throw new AppError(409, "conflict", "Solo un borrador se puede editar.");
  }
  const fields = requireNameAndType(
    input.displayName ?? current.display_name,
    input.personType ?? current.person_type,
  );
  const resolved =
    input.rfc !== undefined || input.genericOrigin
      ? resolvePartyRfc({
          rfc: input.rfc === undefined ? current.rfc : input.rfc,
          genericOrigin: input.genericOrigin,
        })
      : {
          rfc: current.rfc,
          rfcSource: current.rfc_source as "capturado" | "generico",
          rfcOrigin: current.rfc_origin as "nacional" | "extranjero" | null,
        };
  try {
    await tx.execute(sql`
      update parties
      set display_name = ${fields.displayName},
          person_type = ${fields.personType},
          rfc = ${resolved.rfc},
          rfc_source = ${resolved.rfcSource},
          rfc_origin = ${resolved.rfcOrigin},
          updated_by = ${context.userId}::uuid,
          updated_at = now()
      where tenant_id = ${context.tenantId}::uuid and id = ${partyId}::uuid
    `);
  } catch (error) {
    if (isUniqueViolation(error, "parties_tenant_captured_rfc_uidx")) {
      throw duplicateRfcError();
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "party.updated",
    entity: "party",
    entityId: partyId,
  });
  return getParty(tx, context, partyId);
}

export async function confirmParty(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
): Promise<PartyRecord> {
  await requirePartnersActive(tx, context);
  const current = await loadParty(tx, context, partyId);
  if (current.status !== "borrador") {
    throw new AppError(409, "conflict", "Solo un borrador se puede confirmar.");
  }
  if (!current.display_name.trim() || !current.rfc) {
    throw new AppError(400, "bad_request", "Faltan datos para confirmar el tercero.");
  }
  await tx.execute(sql`
    update parties
    set status = 'confirmado',
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${partyId}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "party.confirmed",
    entity: "party",
    entityId: partyId,
  });
  return getParty(tx, context, partyId);
}

export async function discardParty(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
): Promise<PartyRecord> {
  await requirePartnersActive(tx, context);
  const current = await loadParty(tx, context, partyId);
  if (current.status !== "borrador") {
    throw new AppError(409, "conflict", "Solo un borrador se puede descartar.");
  }
  await tx.execute(sql`
    update parties
    set status = 'descartado',
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${partyId}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "party.discarded",
    entity: "party",
    entityId: partyId,
  });
  return getParty(tx, context, partyId);
}

export async function voidParty(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
  reason: string,
): Promise<PartyRecord> {
  await requirePartnersActive(tx, context);
  const motive = reason.trim();
  if (!motive) {
    throw new AppError(400, "bad_request", "La anulación exige un motivo.");
  }
  const current = await loadParty(tx, context, partyId);
  if (current.status !== "confirmado") {
    throw new AppError(409, "conflict", "Solo un tercero confirmado se puede anular.");
  }
  await tx.execute(sql`
    update parties
    set status = 'anulado',
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${partyId}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "party.voided",
    entity: "party",
    entityId: partyId,
    reason: motive,
  });
  return getParty(tx, context, partyId);
}

export async function correctConfirmedRfc(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
  rfc: string,
): Promise<PartyRecord> {
  await requirePartnersActive(tx, context);
  const current = await loadParty(tx, context, partyId);
  if (current.status !== "confirmado") {
    throw new AppError(409, "conflict", "Solo un tercero confirmado admite corrección de RFC.");
  }
  if (current.rfc_source !== "capturado") {
    throw new AppError(409, "conflict", "El RFC genérico no se corrige por este camino.");
  }
  const resolved = resolveCapturedRfc(rfc);
  try {
    await tx.execute(sql`
      update parties
      set rfc = ${resolved.rfc},
          rfc_source = 'capturado',
          rfc_origin = null,
          updated_by = ${context.userId}::uuid,
          updated_at = now()
      where tenant_id = ${context.tenantId}::uuid and id = ${partyId}::uuid
    `);
  } catch (error) {
    if (isUniqueViolation(error, "parties_tenant_captured_rfc_uidx")) {
      throw duplicateRfcError();
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "party.rfc_corrected",
    entity: "party",
    entityId: partyId,
    metadata: { previousRfc: current.rfc, rfc: resolved.rfc },
  });
  return getParty(tx, context, partyId);
}
