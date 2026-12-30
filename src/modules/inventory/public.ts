import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { isUuid } from "@/core/ids";
import { ModuleRegistryService } from "@/core/modules/registry";
import { moneyFromDb } from "./costing";
import { lockProduct } from "./locks";
import { INVENTORY_MODULE_KEY } from "./manifest";
import { normalizeOriginFolio } from "./normalize";

export type OriginRefType = "field_service" | "repair" | "manufacturing";

export type MovementByOriginRef = {
  movementId: string;
  folio: string;
  movementType: string;
  reasonCode: string;
  reasonName: string;
  warehouseId: string;
  originType: OriginRefType;
  originFolio: string;
  confirmedAt: string;
  status: string;
  lines: Array<{
    productId: string;
    lotCode: string | null;
    quantity: string;
    unitCost: string;
    lineAmount: string;
  }>;
};

const ORIGIN_REF_TYPES: readonly string[] = ["field_service", "repair", "manufacturing"];

async function requireInventoryActive(tx: TenantTx, context: TenantContext): Promise<void> {
  if (!(await ModuleRegistryService.isActive(tx, context, INVENTORY_MODULE_KEY))) {
    throw new AppError(403, "forbidden", "Ese módulo no está activo.");
  }
}

export async function listMovementsByOrigin(
  tx: TenantTx,
  context: TenantContext,
  input: { originType: OriginRefType; originFolio: string },
): Promise<MovementByOriginRef[]> {
  await requireInventoryActive(tx, context);
  if (!ORIGIN_REF_TYPES.includes(input.originType)) {
    throw new AppError(400, "bad_request", "El tipo de origen no es válido.");
  }
  const originFolio = normalizeOriginFolio(input.originFolio);
  const rows = await tx.execute<{
    id: string;
    folio: string;
    movement_type: string;
    reason_code: string;
    reason_name: string;
    warehouse_id: string;
    confirmed_at: Date | string;
    status: string;
    product_id: string;
    lot_code: string | null;
    quantity: string;
    quantity_scale: number;
    unit_cost: string;
    unit_cost_scale: number;
    line_amount: string;
    line_amount_scale: number;
  }>(sql`
    select m.id, m.folio, m.movement_type, r.code as reason_code, r.name as reason_name,
           m.warehouse_id, m.confirmed_at, m.status,
           l.product_id, l.lot_code, l.quantity, l.quantity_scale,
           l.unit_cost, l.unit_cost_scale, l.line_amount, l.line_amount_scale
    from inventory_movements m
    join movement_reasons r on r.id = m.reason_id
    join inventory_movement_lines l on l.movement_id = m.id and l.removed_at is null
    where m.tenant_id = ${context.tenantId}::uuid
      and m.origin_type = ${input.originType}
      and m.origin_folio = ${originFolio}
      and m.status in ('confirmado', 'anulado')
    order by m.confirmed_at, m.id, l.id
  `);
  const movements = new Map<string, MovementByOriginRef>();
  for (const row of rows) {
    let movement = movements.get(row.id);
    if (!movement) {
      movement = {
        movementId: row.id,
        folio: row.folio,
        movementType: row.movement_type,
        reasonCode: row.reason_code,
        reasonName: row.reason_name,
        warehouseId: row.warehouse_id,
        originType: input.originType,
        originFolio,
        confirmedAt: new Date(row.confirmed_at).toISOString(),
        status: row.status,
        lines: [],
      };
      movements.set(row.id, movement);
    }
    movement.lines.push({
      productId: row.product_id,
      lotCode: row.lot_code,
      quantity: moneyFromDb(row.quantity, row.quantity_scale).amount,
      unitCost: moneyFromDb(row.unit_cost, row.unit_cost_scale).amount,
      lineAmount: moneyFromDb(row.line_amount, row.line_amount_scale).amount,
    });
  }
  return [...movements.values()];
}

/**
 * Toma el candado exclusivo del producto hasta el fin de la transacción: una confirmación
 * simultánea no puede dejar existencia en un artículo que Catálogo está anulando.
 */
export async function productHasOnHand(
  tx: TenantTx,
  context: TenantContext,
  productId: string,
): Promise<boolean> {
  await requireInventoryActive(tx, context);
  if (!isUuid(productId)) {
    return false;
  }
  await lockProduct(tx, context, productId, "exclusive");
  const rows = await tx.execute<{ found: number }>(sql`
    select 1 as found from inventory_balances
    where tenant_id = ${context.tenantId}::uuid
      and product_id = ${productId}::uuid
      and quantity <> 0
    limit 1
  `);
  return Boolean(rows[0]);
}

export const InventoryService = { listMovementsByOrigin, productHasOnHand };
