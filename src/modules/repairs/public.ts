import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { isUuid } from "@/core/ids";
import { MoneyService, type MoneyValue } from "@/core/money/service";
import { assignedBranchIds, requireRepairsActive, uuidList } from "./services/access";
import { isoOf, quantityFromDb, requireDate } from "./values";

export type UsedItemRef = {
  itemId: string;
  /** Copiado al confirmar el reporte: sigue disponible si el artículo se anula en Catálogo. */
  itemType: "producto" | "servicio";
  sku: string;
  itemName: string;
  unitCode: string;
  quantity: string;
};

export type ConfirmedRepairOrderRef = {
  orderId: string;
  folio: string;
  branchId: string;
  confirmedAt: string;
  usedItems: UsedItemRef[];
};

export type OrderFolioRef = {
  id: string;
  folio: string;
};

/**
 * Órdenes confirmadas, entregadas o no, de las sucursales asignadas a la cuenta, con las refacciones
 * de sus reportes confirmados. No entrega datos personales ni de la entrega. No exige un permiso de
 * este módulo: basta el del llamador, ya comprobado al abrir la transacción (SPEC-REPARACIONES §3.10).
 */
export async function listConfirmedOrders(
  tx: TenantTx,
  context: TenantContext,
  input: { confirmedFrom: string; confirmedTo: string; limit: number; cursor?: string },
): Promise<{ items: ConfirmedRepairOrderRef[]; next_cursor: string | null }> {
  await requireRepairsActive(tx, context);
  const from = requireDate(input.confirmedFrom);
  const to = requireDate(input.confirmedTo);
  if (from > to) {
    throw new AppError(400, "bad_request", "El rango de fechas no es válido.");
  }
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) {
    throw new AppError(400, "bad_request", "El límite de la lista no es válido.");
  }
  if (input.cursor && !isUuid(input.cursor)) {
    throw new AppError(400, "bad_request", "El cursor no es válido.");
  }
  const branches = uuidList(await assignedBranchIds(tx, context));
  const rows = await tx.execute<{
    id: string;
    folio: string;
    branch_id: string;
    confirmed_at: Date | string;
  }>(sql`
    select id, folio, branch_id, confirmed_at
    from repair_orders
    where tenant_id = ${context.tenantId}::uuid
      and status = 'confirmado'
      and branch_id in (${branches})
      and confirmed_at >= (${from}::date)::timestamp at time zone 'America/Mexico_City'
      and confirmed_at < (${to}::date + 1)::timestamp at time zone 'America/Mexico_City'
      and (${input.cursor ?? null}::uuid is null or id < ${input.cursor ?? null}::uuid)
    order by id desc
    limit ${input.limit + 1}
  `);
  const page = pageOf([...rows], input.limit);
  const used = await readUsedItems(tx, context, page.items.map((row) => row.id));
  return {
    items: page.items.map((row) => ({
      orderId: row.id,
      folio: row.folio,
      branchId: row.branch_id,
      confirmedAt: isoOf(row.confirmed_at),
      usedItems: used.get(row.id) ?? [],
    })),
    next_cursor: page.next_cursor,
  };
}

/** Suma por orden y artículo las partidas de los reportes confirmados. */
async function readUsedItems(
  tx: TenantTx,
  context: TenantContext,
  orderIds: string[],
): Promise<Map<string, UsedItemRef[]>> {
  const rows = await tx.execute<{
    order_id: string;
    item_id: string;
    item_type: "producto" | "servicio";
    sku: string;
    item_name: string;
    unit_code: string;
    quantity: string;
    quantity_scale: number;
  }>(sql`
    select r.order_id, l.item_id, l.item_type, l.sku, l.item_name, l.unit_code,
           l.quantity, l.quantity_scale
    from repair_reports r
    join repair_report_lines l on l.report_id = r.id and l.removed_at is null
    where r.tenant_id = ${context.tenantId}::uuid
      and r.status = 'confirmado'
      and r.order_id in (${uuidList(orderIds)})
    order by r.confirmed_at, l.id
  `);
  const totals = new Map<string, Map<string, { ref: UsedItemRef; quantity: MoneyValue }>>();
  for (const row of rows) {
    const items = totals.get(row.order_id) ?? new Map<string, { ref: UsedItemRef; quantity: MoneyValue }>();
    totals.set(row.order_id, items);
    const captured = quantityFromDb(row.quantity, row.quantity_scale);
    const previous = items.get(row.item_id);
    const quantity = previous ? MoneyService.add(previous.quantity, captured) : captured;
    // El nombre que se muestra es el del reporte más reciente.
    items.set(row.item_id, {
      quantity,
      ref: {
        itemId: row.item_id,
        itemType: row.item_type,
        sku: row.sku,
        itemName: row.item_name,
        unitCode: row.unit_code,
        quantity: quantity.amount,
      },
    });
  }
  return new Map(
    [...totals].map(([orderId, items]) => [orderId, [...items.values()].map((item) => item.ref)]),
  );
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
  await requireRepairsActive(tx, context);
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) {
    throw new AppError(400, "bad_request", "El límite de la lista no es válido.");
  }
  if (input.cursor && !isUuid(input.cursor)) {
    throw new AppError(400, "bad_request", "El cursor no es válido.");
  }
  const branches = uuidList(await assignedBranchIds(tx, context));
  const rows = await tx.execute<{ id: string; folio: string }>(sql`
    select id, folio
    from repair_orders
    where tenant_id = ${context.tenantId}::uuid
      and folio is not null
      and branch_id in (${branches})
      and (${input.cursor ?? null}::uuid is null or id < ${input.cursor ?? null}::uuid)
    order by id desc
    limit ${input.limit + 1}
  `);
  return pageOf([...rows], input.limit);
}

export const RepairsService = { listConfirmedOrders, listOrderFolios };
