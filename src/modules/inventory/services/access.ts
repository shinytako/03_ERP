import { sql } from "drizzle-orm";
import { applyTenantGuards, type TenantContext, type TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { ModuleRegistryService } from "@/core/modules/registry";
import { INVENTORY_MODULE_KEY } from "../manifest";

export async function requireInventoryActive(tx: TenantTx, context: TenantContext): Promise<void> {
  if (!(await ModuleRegistryService.isActive(tx, context, INVENTORY_MODULE_KEY))) {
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

/** Todo usuario, incluida Administración, opera solo almacenes asignados (SPEC-ALMACEN §3.12, regla 5). */
export async function requireAssignedWarehouse(
  tx: TenantTx,
  context: TenantContext,
  warehouseId: string,
): Promise<void> {
  const rows = await tx.execute<{ id: string }>(sql`
    select w.id
    from warehouses w
    join user_warehouses uw on uw.warehouse_id = w.id
    where w.tenant_id = ${context.tenantId}::uuid
      and w.id = ${warehouseId}::uuid
      and uw.user_id = ${context.userId}::uuid
      and uw.revoked_at is null
  `);
  if (!rows[0]) {
    throw new AppError(403, "forbidden", "No tienes asignado ese almacén.");
  }
}

/** Almacén asignado y activo. El candado impide que se inactive mientras se mueve existencia. */
export async function requireOperableWarehouse(
  tx: TenantTx,
  context: TenantContext,
  warehouseId: string,
): Promise<void> {
  await requireAssignedWarehouse(tx, context, warehouseId);
  const rows = await tx.execute<{ status: string }>(sql`
    select status from warehouses
    where tenant_id = ${context.tenantId}::uuid and id = ${warehouseId}::uuid
    for share
  `);
  if (rows[0]?.status !== "activo") {
    throw new AppError(409, "conflict", "El almacén no está activo.");
  }
}
