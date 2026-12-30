import { sql } from "drizzle-orm";
import { AuditService } from "../audit/record.ts";
import type { TenantContext, TenantTx } from "../db/tx.ts";
import { AppError } from "../http/errors.ts";

export type CompanyRecord = {
  id: string;
  rfc: string;
  legalName: string;
  tradeName: string | null;
  address: string | null;
  street: string | null;
  exteriorNumber: string | null;
  interiorNumber: string | null;
  neighborhood: string | null;
  municipality: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
  status: string;
  settings: {
    currencyCode: string;
    exchangeRate: string;
    locale: string;
    timezone: string;
    costingPolicy: string | null;
  };
};

export type CompanyUpdateInput = {
  legalName: string;
  tradeName?: string | null;
  address?: string | null;
  street?: string | null;
  exteriorNumber?: string | null;
  interiorNumber?: string | null;
  neighborhood?: string | null;
  municipality?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
};

type CompanyRow = {
  id: string;
  rfc: string;
  legal_name: string;
  trade_name: string | null;
  address: string | null;
  street: string | null;
  exterior_number: string | null;
  interior_number: string | null;
  neighborhood: string | null;
  municipality: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  status: string;
  currency_code: string;
  exchange_rate: string;
  locale: string;
  timezone: string;
  costing_policy: string | null;
};

function mapCompany(row: CompanyRow): CompanyRecord {
  return {
    id: row.id,
    rfc: row.rfc,
    legalName: row.legal_name,
    tradeName: row.trade_name,
    address: row.address,
    street: row.street,
    exteriorNumber: row.exterior_number,
    interiorNumber: row.interior_number,
    neighborhood: row.neighborhood,
    municipality: row.municipality,
    state: row.state,
    country: row.country,
    postalCode: row.postal_code,
    status: row.status,
    settings: {
      currencyCode: row.currency_code,
      exchangeRate: row.exchange_rate,
      locale: row.locale,
      timezone: row.timezone,
      costingPolicy: row.costing_policy,
    },
  };
}

export async function getCompany(tx: TenantTx, context: TenantContext): Promise<CompanyRecord> {
  const rows = await tx.execute<CompanyRow>(sql`
    select t.id, t.rfc, t.legal_name, t.trade_name, t.address,
           t.street, t.exterior_number, t.interior_number, t.neighborhood,
           t.municipality, t.state, t.country, t.postal_code, t.status,
           s.currency_code, s.exchange_rate::text as exchange_rate, s.locale, s.timezone, s.costing_policy
    from tenants t
    join tenant_settings s on s.tenant_id = t.id
    where t.id = ${context.tenantId}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "La empresa no existe.");
  }
  return mapCompany(row);
}

export async function updateCompany(
  tx: TenantTx,
  context: TenantContext,
  input: CompanyUpdateInput,
): Promise<CompanyRecord> {
  const current = await getCompany(tx, context);
  const legalName = input.legalName.trim();
  if (!legalName) {
    throw new AppError(400, "bad_request", "La razón social es obligatoria.");
  }
  const tradeName =
    input.tradeName === undefined ? current.tradeName : emptyToNull(input.tradeName);

  const structuredTouched = hasStructuredAddress(input);
  let street = input.street === undefined ? current.street : emptyToNull(input.street);
  const exteriorNumber =
    input.exteriorNumber === undefined ? current.exteriorNumber : emptyToNull(input.exteriorNumber);
  const interiorNumber =
    input.interiorNumber === undefined ? current.interiorNumber : emptyToNull(input.interiorNumber);
  const neighborhood =
    input.neighborhood === undefined ? current.neighborhood : emptyToNull(input.neighborhood);
  const municipality =
    input.municipality === undefined ? current.municipality : emptyToNull(input.municipality);
  const state = input.state === undefined ? current.state : emptyToNull(input.state);
  const country = input.country === undefined ? current.country : emptyToNull(input.country);
  const postalCode =
    input.postalCode === undefined ? current.postalCode : emptyToNull(input.postalCode);

  if (!structuredTouched && input.address !== undefined && !street) {
    street = emptyToNull(input.address);
  }

  const address = structuredTouched
    ? composeAddress({
        street,
        exteriorNumber,
        interiorNumber,
        neighborhood,
        municipality,
        state,
        country,
        postalCode,
      })
    : input.address === undefined
      ? current.address
      : emptyToNull(input.address);

  await tx.execute(sql`
    update tenants
    set legal_name = ${legalName},
        trade_name = ${tradeName},
        address = ${address},
        street = ${street},
        exterior_number = ${exteriorNumber},
        interior_number = ${interiorNumber},
        neighborhood = ${neighborhood},
        municipality = ${municipality},
        state = ${state},
        country = ${country},
        postal_code = ${postalCode},
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where id = ${context.tenantId}::uuid
  `);

  await AuditService.record(tx, context, {
    action: "company.updated",
    entity: "tenant",
    entityId: context.tenantId,
    metadata: {
      legalName,
      tradeName,
      address,
      street,
      exteriorNumber,
      interiorNumber,
      neighborhood,
      municipality,
      state,
      country,
      postalCode,
    },
  });

  return getCompany(tx, context);
}

function hasStructuredAddress(input: CompanyUpdateInput): boolean {
  return (
    input.street !== undefined ||
    input.exteriorNumber !== undefined ||
    input.interiorNumber !== undefined ||
    input.neighborhood !== undefined ||
    input.municipality !== undefined ||
    input.state !== undefined ||
    input.country !== undefined ||
    input.postalCode !== undefined
  );
}

function composeAddress(fields: {
  street: string | null;
  exteriorNumber: string | null;
  interiorNumber: string | null;
  neighborhood: string | null;
  municipality: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
}): string | null {
  const parts = [
    fields.street,
    fields.exteriorNumber ? `No. Ext. ${fields.exteriorNumber}` : null,
    fields.interiorNumber ? `No. Int. ${fields.interiorNumber}` : null,
    fields.neighborhood,
    fields.municipality,
    fields.state,
    fields.postalCode ? `C.P. ${fields.postalCode}` : null,
    fields.country,
  ].filter((part): part is string => Boolean(part));
  return parts.length ? parts.join(", ") : null;
}

function emptyToNull(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
