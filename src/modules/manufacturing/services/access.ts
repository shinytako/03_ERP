import { sql, type SQL } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { getUser } from "@/core/master/users";
import { ModuleRegistryService } from "@/core/modules/registry";
import { MANUFACTURING_MODULE_KEY } from "../manifest";

export async function requireManufacturingActive(
  tx: TenantTx,
  context: TenantContext,
): Promise<void> {
  if (!(await ModuleRegistryService.isActive(tx, context, MANUFACTURING_MODULE_KEY))) {
    throw new AppError(403, "forbidden", "Ese módulo no está activo.");
  }
}

export async function assignedBranchIds(tx: TenantTx, context: TenantContext): Promise<string[]> {
  return (await getUser(tx, context, context.userId)).branchIds;
}

/** Toda mutación usa la sucursal del documento (SPEC §3.8 y regla 2). */
export function requireDocumentBranch(context: TenantContext, branchId: string): void {
  if (context.branchId?.toLowerCase() !== branchId) {
    throw new AppError(409, "conflict", "Activa la sucursal del documento para operarlo.");
  }
}

export async function userNames(
  tx: TenantTx,
  context: TenantContext,
  userIds: Array<string | null>,
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const userId of new Set(userIds)) {
    if (userId) {
      names.set(userId, (await getUser(tx, context, userId)).displayName);
    }
  }
  return names;
}

/** Lista para `in (...)`. Una lista vacía no coincide con nada. */
export function uuidList(ids: string[]): SQL {
  if (ids.length === 0) {
    return sql`null::uuid`;
  }
  return sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
}
