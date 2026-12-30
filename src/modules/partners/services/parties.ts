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

export type PartyOrigin = "nacional" | "extranjero";

export type PartyProfileInput = {
  street?: string | null;
  exteriorNumber?: string | null;
  interiorNumber?: string | null;
  neighborhood?: string | null;
  municipality?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
  email?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
};

export type PartyRecord = {
  id: string;
  displayName: string;
  personType: string;
  origin: PartyOrigin;
  rfc: string;
  rfcSource: string;
  rfcOrigin: string | null;
  genericRfc: boolean;
  status: string;
  street: string | null;
  exteriorNumber: string | null;
  interiorNumber: string | null;
  neighborhood: string | null;
  municipality: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
};

type PartyRow = {
  id: string;
  display_name: string;
  person_type: string;
  origin: string;
  rfc: string;
  rfc_source: string;
  rfc_origin: string | null;
  status: string;
  street: string | null;
  exterior_number: string | null;
  interior_number: string | null;
  neighborhood: string | null;
  municipality: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
};

const PARTY_COLUMNS = sql`
  id, display_name, person_type, origin, rfc, rfc_source, rfc_origin, status,
  street, exterior_number, interior_number, neighborhood, municipality, state,
  country, postal_code, email, phone, whatsapp
`;

function mapParty(row: PartyRow): PartyRecord {
  return {
    id: row.id,
    displayName: row.display_name,
    personType: row.person_type,
    origin: row.origin === "extranjero" ? "extranjero" : "nacional",
    rfc: row.rfc,
    rfcSource: row.rfc_source,
    rfcOrigin: row.rfc_origin,
    genericRfc: row.rfc_source === "generico" || isGenericRfc(row.rfc),
    status: row.status,
    street: row.street,
    exteriorNumber: row.exterior_number,
    interiorNumber: row.interior_number,
    neighborhood: row.neighborhood,
    municipality: row.municipality,
    state: row.state,
    country: row.country,
    postalCode: row.postal_code,
    email: row.email,
    phone: row.phone,
    whatsapp: row.whatsapp,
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
    select ${PARTY_COLUMNS}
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

function requireOrigin(origin: string | null | undefined): PartyOrigin {
  if (origin === "nacional" || origin === "extranjero") {
    return origin;
  }
  throw new AppError(400, "bad_request", "Indica si el tercero es nacional o extranjero.");
}

function emptyToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function profileFromInput(input: PartyProfileInput, current?: PartyRow) {
  return {
    street: input.street === undefined ? (current?.street ?? null) : emptyToNull(input.street),
    exteriorNumber:
      input.exteriorNumber === undefined
        ? (current?.exterior_number ?? null)
        : emptyToNull(input.exteriorNumber),
    interiorNumber:
      input.interiorNumber === undefined
        ? (current?.interior_number ?? null)
        : emptyToNull(input.interiorNumber),
    neighborhood:
      input.neighborhood === undefined
        ? (current?.neighborhood ?? null)
        : emptyToNull(input.neighborhood),
    municipality:
      input.municipality === undefined
        ? (current?.municipality ?? null)
        : emptyToNull(input.municipality),
    state: input.state === undefined ? (current?.state ?? null) : emptyToNull(input.state),
    country: input.country === undefined ? (current?.country ?? null) : emptyToNull(input.country),
    postalCode:
      input.postalCode === undefined ? (current?.postal_code ?? null) : emptyToNull(input.postalCode),
    email: input.email === undefined ? (current?.email ?? null) : emptyToNull(input.email),
    phone: input.phone === undefined ? (current?.phone ?? null) : emptyToNull(input.phone),
    whatsapp: input.whatsapp === undefined ? (current?.whatsapp ?? null) : emptyToNull(input.whatsapp),
  };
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
        select ${PARTY_COLUMNS}
        from parties
        where tenant_id = ${context.tenantId}::uuid and id > ${input.cursor}::uuid
        order by id
        limit ${input.limit + 1}
      `)
    : await tx.execute<PartyRow>(sql`
        select ${PARTY_COLUMNS}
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
    origin?: string | null;
    rfc?: string | null;
    genericOrigin?: string | null;
  } & PartyProfileInput,
): Promise<PartyRecord> {
  await requirePartnersActive(tx, context);
  const fields = requireNameAndType(input.displayName, input.personType);
  const origin = requireOrigin(input.origin ?? input.genericOrigin);
  if (!input.rfc?.trim() && !input.genericOrigin) {
    throw new AppError(400, "bad_request", "El RFC no está lleno.");
  }
  if (input.genericOrigin && input.genericOrigin !== origin) {
    throw new AppError(400, "bad_request", "El RFC genérico debe coincidir con el tipo del tercero.");
  }
  const resolved = resolvePartyRfc({
    rfc: input.rfc,
    genericOrigin: input.rfc?.trim() ? null : origin,
  });
  const profile = profileFromInput(input);
  const id = uuidv7();
  try {
    await tx.execute(sql`
      insert into parties (
        id, tenant_id, display_name, person_type, origin, rfc, rfc_source, rfc_origin, status,
        street, exterior_number, interior_number, neighborhood, municipality, state, country,
        postal_code, email, phone, whatsapp,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${fields.displayName},
        ${fields.personType},
        ${origin},
        ${resolved.rfc},
        ${resolved.rfcSource},
        ${resolved.rfcOrigin},
        'borrador',
        ${profile.street},
        ${profile.exteriorNumber},
        ${profile.interiorNumber},
        ${profile.neighborhood},
        ${profile.municipality},
        ${profile.state},
        ${profile.country},
        ${profile.postalCode},
        ${profile.email},
        ${profile.phone},
        ${profile.whatsapp},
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
    metadata: { rfc: resolved.rfc, rfcSource: resolved.rfcSource, origin },
  });
  return getParty(tx, context, id);
}

async function writePartyFields(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
  current: PartyRow,
  input: {
    displayName?: string;
    personType?: string;
    origin?: string | null;
    rfc?: string | null;
    genericOrigin?: string | null;
  } & PartyProfileInput,
): Promise<void> {
  const fields = requireNameAndType(
    input.displayName ?? current.display_name,
    input.personType ?? current.person_type,
  );
  const origin = requireOrigin(input.origin ?? input.genericOrigin ?? current.origin);
  const rfcProvided = input.rfc !== undefined;
  const rawRfc = rfcProvided ? (input.rfc ?? "") : current.rfc;
  if (rfcProvided && !rawRfc.trim() && !input.genericOrigin) {
    throw new AppError(400, "bad_request", "El RFC no está lleno.");
  }
  if (input.genericOrigin && input.genericOrigin !== origin) {
    throw new AppError(400, "bad_request", "El RFC genérico debe coincidir con el tipo del tercero.");
  }
  const nextRfc = !rawRfc.trim()
    ? resolvePartyRfc({ rfc: null, genericOrigin: origin })
    : !rfcProvided && current.rfc_source === "generico"
      ? resolvePartyRfc({ rfc: null, genericOrigin: origin })
      : isGenericRfc(rawRfc.trim().toUpperCase())
        ? resolvePartyRfc({ rfc: null, genericOrigin: origin })
        : resolvePartyRfc({ rfc: rawRfc, genericOrigin: null });
  const profile = profileFromInput(input, current);
  try {
    await tx.execute(sql`
      update parties
      set display_name = ${fields.displayName},
          person_type = ${fields.personType},
          origin = ${origin},
          rfc = ${nextRfc.rfc},
          rfc_source = ${nextRfc.rfcSource},
          rfc_origin = ${nextRfc.rfcOrigin},
          street = ${profile.street},
          exterior_number = ${profile.exteriorNumber},
          interior_number = ${profile.interiorNumber},
          neighborhood = ${profile.neighborhood},
          municipality = ${profile.municipality},
          state = ${profile.state},
          country = ${profile.country},
          postal_code = ${profile.postalCode},
          email = ${profile.email},
          phone = ${profile.phone},
          whatsapp = ${profile.whatsapp},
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
}

export async function updateDraftParty(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
  input: {
    displayName?: string;
    personType?: string;
    origin?: string | null;
    rfc?: string | null;
    genericOrigin?: string | null;
  } & PartyProfileInput,
): Promise<PartyRecord> {
  await requirePartnersActive(tx, context);
  const current = await loadParty(tx, context, partyId);
  if (current.status !== "borrador") {
    throw new AppError(409, "conflict", "Solo un borrador se puede editar con este permiso.");
  }
  await writePartyFields(tx, context, partyId, current, input);
  await AuditService.record(tx, context, {
    action: "party.updated",
    entity: "party",
    entityId: partyId,
  });
  return getParty(tx, context, partyId);
}

export async function updateConfirmedParty(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
  input: {
    displayName?: string;
    personType?: string;
    origin?: string | null;
    rfc?: string | null;
    genericOrigin?: string | null;
  } & PartyProfileInput,
): Promise<PartyRecord> {
  await requirePartnersActive(tx, context);
  const current = await loadParty(tx, context, partyId);
  if (current.status !== "confirmado") {
    throw new AppError(409, "conflict", "Solo un tercero confirmado se puede editar.");
  }
  await writePartyFields(tx, context, partyId, current, input);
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
