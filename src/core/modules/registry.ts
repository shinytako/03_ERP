import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "../db/tx.ts";

export async function isActive(
  tx: TenantTx,
  context: TenantContext,
  moduleKey: string,
): Promise<boolean> {
  const rows = await tx.execute<{ status: string }>(sql`
    select status from tenant_modules
    where tenant_id = ${context.tenantId}::uuid and module_key = ${moduleKey}
  `);
  return rows[0]?.status === "activo";
}

export const ModuleRegistryService = { isActive };
