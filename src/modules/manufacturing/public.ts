import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { isUuid } from "@/core/ids";
import { assignedBranchIds, requireManufacturingActive, uuidList } from "./services/access";
import { NO_PRODUCTION, readProduction, readUsedInputs } from "./services/totals";
import { isoOf, quantityFromDb, requireDate } from "./values";

export type UsedInputRef = {
  productId: string;
  sku: string;
  productName: string;
  unitCode: string;
  quantity: string;
};

export type OrderFolioRef = {
  id: string;
  folio: string;
};

export type ConfirmedManufacturingOrderRef = {
  orderId: string;
  folio: string;
  branchId: string;
  confirmedAt: string;
  finished: boolean;
  product: {
    productId: string;
    sku: string;
    productName: string;
    unitCode: string;
    requestedQuantity: string;
    producedQuantity: string;
  };
  usedInputs: UsedInputRef[];
};

/**
 * Órdenes confirmadas, en cualquier avance, de las sucursales asignadas a la cuenta, con lo producido
 * y los insumos usados en sus reportes confirmados. No entrega insumos previstos, notas ni autores.
 * No exige un permiso de este módulo: basta el del llamador, ya comprobado al abrir la transacción
 * (SPEC-FABRICACIONES §3.10).
 */
export async function listConfirmedOrders(
  tx: TenantTx,
  context: TenantContext,
  input: { confirmedFrom: string; confirmedTo: string; limit: number; cursor?: string },
): Promise<{ items: ConfirmedManufacturingOrderRef[]; next_cursor: string | null }> {
  await requireManufacturingActive(tx, context);
  const from = requireDate(input.confirmedFrom);
  const to = requireDate(input.confirmedTo);
  if (from > to) {
    throw new AppError(400, "bad_request", "El rango de fechas no es válido.");
  }
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) {
    throw new AppError(400, "bad_request", "El límite de la lista no es válido.");
  }
  const cursor = input.cursor ?? null;
  if (cursor !== null && (typeof cursor !== "string" || !isUuid(cursor))) {
    throw new AppError(400, "bad_request", "El cursor no es válido.");
  }
  const branches = uuidList(await assignedBranchIds(tx, context));
  const rows = await tx.execute<{
    id: string;
    folio: string;
    branch_id: string;
    confirmed_at: Date | string;
    product_id: string;
    sku: string;
    product_name: string;
    unit_code: string;
    requested_quantity: string;
    requested_quantity_scale: number;
  }>(sql`
    select id, folio, branch_id, confirmed_at, product_id, sku, product_name, unit_code,
           requested_quantity, requested_quantity_scale
    from manufacturing_orders
    where tenant_id = ${context.tenantId}::uuid
      and status = 'confirmado'
      and branch_id in (${branches})
      and confirmed_at >= (${from}::date)::timestamp at time zone 'America/Mexico_City'
      and confirmed_at < (${to}::date + 1)::timestamp at time zone 'America/Mexico_City'
      and (${cursor}::uuid is null or id < ${cursor}::uuid)
    order by id desc
    limit ${input.limit + 1}
  `);
  const page = pageOf([...rows], input.limit);
  const ids = page.items.map((row) => row.id);
  const production = await readProduction(tx, context, ids);
  const used = await readUsedInputs(tx, context, ids);
  return {
    items: page.items.map((row) => {
      const totals = production.get(row.id) ?? NO_PRODUCTION;
      return {
        orderId: row.id,
        folio: row.folio,
        branchId: row.branch_id,
        confirmedAt: isoOf(row.confirmed_at),
        finished: totals.progress === "terminada",
        product: {
          productId: row.product_id,
          sku: row.sku,
          productName: row.product_name,
          unitCode: row.unit_code,
          requestedQuantity: quantityFromDb(row.requested_quantity, row.requested_quantity_scale)
            .amount,
          producedQuantity: totals.produced.amount,
        },
        usedInputs: [...(used.get(row.id)?.values() ?? [])].map((item) => ({
          productId: item.productId,
          sku: item.sku,
          productName: item.productName,
          unitCode: item.unitCode,
          quantity: item.quantity.amount,
        })),
      };
    }),
    next_cursor: page.next_cursor,
  };
}

/**
 * Folios de órdenes de las sucursales asignadas a la cuenta. Un borrador no tiene folio.
 * No exige un permiso de este módulo: basta el del llamador.
 */
export async function listOrderFolios(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: OrderFolioRef[]; next_cursor: string | null }> {
  await requireManufacturingActive(tx, context);
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) {
    throw new AppError(400, "bad_request", "El límite de la lista no es válido.");
  }
  const cursor = input.cursor ?? null;
  if (cursor !== null && (typeof cursor !== "string" || !isUuid(cursor))) {
    throw new AppError(400, "bad_request", "El cursor no es válido.");
  }
  const branches = uuidList(await assignedBranchIds(tx, context));
  const rows = await tx.execute<{ id: string; folio: string }>(sql`
    select id, folio
    from manufacturing_orders
    where tenant_id = ${context.tenantId}::uuid
      and folio is not null
      and branch_id in (${branches})
      and (${cursor}::uuid is null or id < ${cursor}::uuid)
    order by id desc
    limit ${input.limit + 1}
  `);
  return pageOf([...rows], input.limit);
}

export const ManufacturingService = { listConfirmedOrders, listOrderFolios };
