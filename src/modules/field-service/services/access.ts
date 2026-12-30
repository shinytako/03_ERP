import { sql, type SQL } from "drizzle-orm";
import {
  applyTenantGuards,
  runInTenantTx,
  type TenantContext,
  type TenantTx,
} from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { getUser } from "@/core/master/users";
import { ModuleRegistryService } from "@/core/modules/registry";
import { FIELD_SERVICE_MODULE_KEY } from "../manifest";

export async function requireFieldServiceActive(
  tx: TenantTx,
  context: TenantContext,
): Promise<void> {
  if (!(await ModuleRegistryService.isActive(tx, context, FIELD_SERVICE_MODULE_KEY))) {
    throw new AppError(403, "forbidden", "Ese módulo no está activo.");
  }
}

/** Consulta si la cuenta tiene además otro permiso, con las mismas guardas del núcleo. */
export async function hasPermission(
  tx: TenantTx,
  context: TenantContext,
  permission: string,
): Promise<boolean> {
  try {
    await applyTenantGuards(tx, { ...context, permission }, permission);
    return true;
  } catch (error) {
    if (error instanceof AppError && error.status === 403) {
      return false;
    }
    throw error;
  }
}

/** Las órdenes se consultan con `orders.read_all` o, sin él, con `orders.read`. */
export async function runOrderRead<T>(
  context: Omit<TenantContext, "permission">,
  fn: (tx: TenantTx, context: TenantContext) => Promise<T>,
): Promise<T> {
  const run = (permission: string) => runInTenantTx({ ...context, permission }, permission, fn);
  try {
    return await run("field_service.orders.read_all");
  } catch (error) {
    if (error instanceof AppError && error.status === 403) {
      return run("field_service.orders.read");
    }
    throw error;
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

export async function lockTenantKey(
  tx: TenantTx,
  context: TenantContext,
  name: string,
): Promise<void> {
  const key = `field_service.${name}:${context.tenantId}`;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}
