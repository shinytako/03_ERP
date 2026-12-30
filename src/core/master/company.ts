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
  status: string;
  settings: {
    currencyCode: string;
    exchangeRate: string;
    locale: string;
    timezone: string;
    costingPolicy: string | null;
  };
};

type CompanyRow = {
  id: string;
  rfc: string;
  legal_name: string;
  trade_name: string | null;
  address: string | null;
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
    select t.id, t.rfc, t.legal_name, t.trade_name, t.address, t.status,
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
  input: { legalName: string; tradeName?: string | null; address?: string | null },
): Promise<CompanyRecord> {
  const current = await getCompany(tx, context);
  const legalName = input.legalName.trim();
  if (!legalName) {
    throw new AppError(400, "bad_request", "La razón social es obligatoria.");
  }
  const tradeName =
    input.tradeName === undefined ? current.tradeName : emptyToNull(input.tradeName);
  const address = input.address === undefined ? current.address : emptyToNull(input.address);

  await tx.execute(sql`
    update tenants
    set legal_name = ${legalName},
        trade_name = ${tradeName},
        address = ${address},
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where id = ${context.tenantId}::uuid
  `);

  await AuditService.record(tx, context, {
    action: "company.updated",
    entity: "tenant",
    entityId: context.tenantId,
    metadata: { legalName, tradeName, address },
  });

  return getCompany(tx, context);
}

function emptyToNull(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
