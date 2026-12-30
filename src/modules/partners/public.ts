import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { ModuleRegistryService } from "@/core/modules/registry";
import { PARTNERS_MODULE_KEY } from "./manifest";
import { isGenericRfc } from "./rfc";

export type PartyRef = {
  id: string;
  displayName: string;
  personType: string;
  rfc: string;
  genericRfc: boolean;
};

export async function getActiveParty(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
): Promise<PartyRef> {
  if (!(await ModuleRegistryService.isActive(tx, context, PARTNERS_MODULE_KEY))) {
    throw new AppError(403, "forbidden", "Ese módulo no está activo.");
  }
  const rows = await tx.execute<{
    id: string;
    display_name: string;
    person_type: string;
    rfc: string;
    rfc_source: string;
    status: string;
    tenant_id: string;
  }>(sql`
    select id, tenant_id, display_name, person_type, rfc, rfc_source, status
    from parties
    where id = ${partyId}::uuid
  `);
  const row = rows[0];
  if (!row || row.tenant_id !== context.tenantId || row.status !== "confirmado") {
    throw new AppError(404, "not_found", "El tercero no está disponible.");
  }
  return {
    id: row.id,
    displayName: row.display_name,
    personType: row.person_type,
    rfc: row.rfc,
    genericRfc: row.rfc_source === "generico" || isGenericRfc(row.rfc),
  };
}

export const PartnersService = { getActiveParty };
