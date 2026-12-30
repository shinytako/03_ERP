import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { moneyFromDb } from "../costing";
import { normalizeCode } from "../normalize";
import { requireAssignedWarehouse, requireInventoryActive } from "./access";
import { productLabels } from "./products";

export type KardexFilters = {
  warehouseId?: string;
  productId?: string;
  lotCode?: string;
  from?: string;
  to?: string;
  limit: number;
  cursor?: string;
};

type StockIdentity = {
  id: string;
  warehouseId: string;
  warehouseCode: string;
  productId: string;
  sku: string | null;
  productName: string | null;
  lotCode: string | null;
};

export type SimpleKardexItem = StockIdentity & {
  quantity: string;
  unitCost: string;
  stockValue: string;
};

export type DetailedKardexItem = StockIdentity & {
  createdAt: string;
  movementId: string;
  folio: string;
  movementType: string;
  reasonCode: string;
  reasonName: string;
  originType: string;
  originFolio: string | null;
  flow: string;
  quantity: string;
  balanceQuantity: string;
  unitCost: string;
  lineAmount: string;
};

type Page<T> = { items: T[]; next_cursor: string | null };

const SIMPLE_CURSOR = /^([0-9a-f-]{36})_([0-9a-f-]{36})_([0-9a-f-]{36})$/i;
/** Ocupa el lugar del lote nulo al ordenar y paginar la vista simple. */
const NO_LOT = "00000000-0000-0000-0000-000000000000";

function requireDate(value: string | undefined): string | null {
  if (!value) {
    return null;
  }
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, "bad_request", "La fecha del filtro no es válida.");
  }
  return value;
}

async function prepareFilters(
  tx: TenantTx,
  context: TenantContext,
  filters: KardexFilters,
): Promise<{ warehouseId: string | null; productId: string | null; lotCode: string | null }> {
  await requireInventoryActive(tx, context);
  if (filters.warehouseId) {
    await requireAssignedWarehouse(tx, context, filters.warehouseId);
  }
  return {
    warehouseId: filters.warehouseId ?? null,
    productId: filters.productId ?? null,
    lotCode: normalizeCode(filters.lotCode ?? "") || null,
  };
}

export async function listSimpleKardex(
  tx: TenantTx,
  context: TenantContext,
  filters: KardexFilters,
): Promise<Page<SimpleKardexItem>> {
  const { warehouseId, productId, lotCode } = await prepareFilters(tx, context, filters);
  const cursor = filters.cursor ? SIMPLE_CURSOR.exec(filters.cursor) : null;
  if (filters.cursor && !cursor) {
    throw new AppError(400, "bad_request", "El cursor no es válido.");
  }
  const rows = await tx.execute<{
    warehouse_id: string;
    warehouse_code: string;
    product_id: string;
    lot_key: string;
    lot_code: string | null;
    quantity: string;
    quantity_scale: number;
    unit_cost: string;
    unit_cost_scale: number;
    stock_value: string;
    stock_value_scale: number;
  }>(sql`
    select b.warehouse_id, w.code as warehouse_code, b.product_id,
           coalesce(b.lot_id, ${NO_LOT}::uuid) as lot_key, l.code as lot_code,
           b.quantity, b.quantity_scale, b.unit_cost, b.unit_cost_scale,
           b.stock_value, b.stock_value_scale
    from inventory_balances b
    join warehouses w on w.id = b.warehouse_id
    join user_warehouses uw
      on uw.warehouse_id = b.warehouse_id
      and uw.user_id = ${context.userId}::uuid
      and uw.revoked_at is null
    left join inventory_lots l on l.id = b.lot_id
    where b.tenant_id = ${context.tenantId}::uuid
      and (${warehouseId}::uuid is null or b.warehouse_id = ${warehouseId}::uuid)
      and (${productId}::uuid is null or b.product_id = ${productId}::uuid)
      and (${lotCode}::text is null or l.code = ${lotCode}::text)
      and (
        ${cursor?.[1] ?? null}::uuid is null
        or (b.warehouse_id, b.product_id, coalesce(b.lot_id, ${NO_LOT}::uuid))
           > (${cursor?.[1] ?? null}::uuid, ${cursor?.[2] ?? null}::uuid, ${cursor?.[3] ?? null}::uuid)
      )
    order by b.warehouse_id, b.product_id, coalesce(b.lot_id, ${NO_LOT}::uuid)
    limit ${filters.limit + 1}
  `);
  const labels = await productLabels(tx, context, rows.map((row) => row.product_id));
  return pageOf(
    rows.map((row) => ({
      id: `${row.warehouse_id}_${row.product_id}_${row.lot_key}`,
      warehouseId: row.warehouse_id,
      warehouseCode: row.warehouse_code,
      productId: row.product_id,
      sku: labels.get(row.product_id)?.sku ?? null,
      productName: labels.get(row.product_id)?.name ?? null,
      lotCode: row.lot_code,
      quantity: moneyFromDb(row.quantity, row.quantity_scale).amount,
      unitCost: moneyFromDb(row.unit_cost, row.unit_cost_scale).amount,
      stockValue: moneyFromDb(row.stock_value, row.stock_value_scale).amount,
    })),
    filters.limit,
  );
}

export async function listDetailedKardex(
  tx: TenantTx,
  context: TenantContext,
  filters: KardexFilters,
): Promise<Page<DetailedKardexItem>> {
  const { warehouseId, productId, lotCode } = await prepareFilters(tx, context, filters);
  const from = requireDate(filters.from);
  const to = requireDate(filters.to);
  const rows = await tx.execute<{
    id: string;
    warehouse_id: string;
    warehouse_code: string;
    product_id: string;
    lot_code: string | null;
    created_at: Date | string;
    movement_id: string;
    folio: string;
    movement_type: string;
    reason_code: string;
    reason_name: string;
    origin_type: string;
    origin_folio: string | null;
    flow: string;
    quantity: string;
    quantity_scale: number;
    balance_quantity: string;
    balance_quantity_scale: number;
    unit_cost: string;
    unit_cost_scale: number;
    line_amount: string;
    line_amount_scale: number;
  }>(sql`
    select k.id, k.warehouse_id, w.code as warehouse_code, k.product_id, l.code as lot_code,
           k.created_at, k.movement_id, k.folio, k.movement_type,
           r.code as reason_code, r.name as reason_name, k.origin_type, k.origin_folio, k.flow,
           k.quantity, k.quantity_scale, k.balance_quantity, k.balance_quantity_scale,
           k.unit_cost, k.unit_cost_scale, k.line_amount, k.line_amount_scale
    from inventory_kardex k
    join warehouses w on w.id = k.warehouse_id
    join movement_reasons r on r.id = k.reason_id
    join user_warehouses uw
      on uw.warehouse_id = k.warehouse_id
      and uw.user_id = ${context.userId}::uuid
      and uw.revoked_at is null
    left join inventory_lots l on l.id = k.lot_id
    where k.tenant_id = ${context.tenantId}::uuid
      and (${warehouseId}::uuid is null or k.warehouse_id = ${warehouseId}::uuid)
      and (${productId}::uuid is null or k.product_id = ${productId}::uuid)
      and (${lotCode}::text is null or l.code = ${lotCode}::text)
      and (
        ${from}::date is null
        or k.created_at >= (${from}::date)::timestamp at time zone 'America/Mexico_City'
      )
      and (
        ${to}::date is null
        or k.created_at < (${to}::date + 1)::timestamp at time zone 'America/Mexico_City'
      )
      and (${filters.cursor ?? null}::uuid is null or k.id > ${filters.cursor ?? null}::uuid)
    order by k.id
    limit ${filters.limit + 1}
  `);
  const labels = await productLabels(tx, context, rows.map((row) => row.product_id));
  return pageOf(
    rows.map((row) => ({
      id: row.id,
      warehouseId: row.warehouse_id,
      warehouseCode: row.warehouse_code,
      productId: row.product_id,
      sku: labels.get(row.product_id)?.sku ?? null,
      productName: labels.get(row.product_id)?.name ?? null,
      lotCode: row.lot_code,
      createdAt: new Date(row.created_at).toISOString(),
      movementId: row.movement_id,
      folio: row.folio,
      movementType: row.movement_type,
      reasonCode: row.reason_code,
      reasonName: row.reason_name,
      originType: row.origin_type,
      originFolio: row.origin_folio,
      flow: row.flow,
      quantity: moneyFromDb(row.quantity, row.quantity_scale).amount,
      balanceQuantity: moneyFromDb(row.balance_quantity, row.balance_quantity_scale).amount,
      unitCost: moneyFromDb(row.unit_cost, row.unit_cost_scale).amount,
      lineAmount: moneyFromDb(row.line_amount, row.line_amount_scale).amount,
    })),
    filters.limit,
  );
}
