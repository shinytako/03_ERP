import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { isUniqueViolation } from "@/core/db/unique";
import { FolioService } from "@/core/folios/issue";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { uuidv7 } from "@/core/ids";
import { ModuleRegistryService } from "@/core/modules/registry";
import type { CatalogItemRef } from "@/modules/catalog/public";
import { InventoryService } from "@/modules/inventory/public";
import { MANUFACTURING_DOCUMENT_TYPES, MANUFACTURING_ORIGIN_TYPE } from "../manifest";
import {
  acceptQuantity,
  isoOf,
  optionalText,
  quantityFromDb,
  requireMotive,
  shownDifference,
  valueOf,
  ZERO,
} from "../values";
import {
  assignedBranchIds,
  requireDocumentBranch,
  requireManufacturingActive,
  userNames,
  uuidList,
} from "./access";
import {
  findProduct,
  freezeLines,
  prepareLines,
  readLines,
  replaceLines,
  requireProduct,
  type LineInput,
  type LineRecord,
} from "./lines";
import {
  NO_PRODUCTION,
  readProduction,
  readUsedInputs,
  type OrderProgress,
  type UsedInput,
} from "./totals";

export type OrderInput = {
  productId: string;
  requestedQuantity: string;
  notes?: string | null;
  lines: LineInput[];
};

/** Avance, totales y diferencias se deducen de los reportes confirmados. Nulos si la orden no está confirmada. */
export type OrderItem = {
  id: string;
  branchId: string;
  productId: string;
  sku: string | null;
  productName: string | null;
  unitCode: string | null;
  requestedQuantity: string;
  producedQuantity: string | null;
  /** Producido total menos cantidad pedida. */
  productionDifference: string | null;
  status: string;
  folio: string | null;
  createdAt: string;
  confirmedAt: string | null;
  progress: OrderProgress | null;
};

export type InputSummary = {
  productId: string;
  sku: string | null;
  productName: string | null;
  unitCode: string | null;
  /** "0" si el insumo se usó sin estar previsto. */
  plannedQuantity: string;
  usedQuantity: string | null;
  /** Usado total menos previsto. */
  consumptionDifference: string | null;
};

export type OrderRecord = OrderItem & {
  notes: string | null;
  authorName: string | null;
  /** Insumos previstos. */
  lines: LineRecord[];
  /** Insumos previstos y, después, los usados que no estaban previstos. */
  inputs: InputSummary[];
};

export type OrderRow = {
  id: string;
  branch_id: string;
  product_id: string;
  sku: string | null;
  product_name: string | null;
  unit_code: string | null;
  requested_quantity: string;
  requested_quantity_scale: number;
  notes: string | null;
  status: string;
  folio: string | null;
  confirmed_at: Date | string | null;
  created_by: string;
  created_at: Date | string;
  finished: boolean;
};

const ORDER_SELECT = sql`
  select o.id, o.branch_id, o.product_id, o.sku, o.product_name, o.unit_code,
         o.requested_quantity, o.requested_quantity_scale, o.notes, o.status, o.folio,
         o.confirmed_at, o.created_by, o.created_at,
         exists (
           select 1 from manufacturing_reports f
           where f.tenant_id = o.tenant_id and f.order_id = o.id
             and f.report_type = 'final' and f.status = 'confirmado'
         ) as finished
  from manufacturing_orders o
`;

async function mapOrders(
  tx: TenantTx,
  context: TenantContext,
  rows: OrderRow[],
): Promise<OrderItem[]> {
  const live = new Map<string, CatalogItemRef | null>();
  for (const row of rows) {
    if (row.sku === null && !live.has(row.product_id)) {
      live.set(row.product_id, await findProduct(tx, context, row.product_id));
    }
  }
  const production = await readProduction(
    tx,
    context,
    rows.filter((row) => row.status === "confirmado").map((row) => row.id),
  );
  return rows.map((row) => {
    const product = live.get(row.product_id);
    const requested = quantityFromDb(row.requested_quantity, row.requested_quantity_scale);
    const totals = row.status === "confirmado" ? (production.get(row.id) ?? NO_PRODUCTION) : null;
    return {
      id: row.id,
      branchId: row.branch_id,
      productId: row.product_id,
      sku: row.sku ?? product?.sku ?? null,
      productName: row.product_name ?? product?.name ?? null,
      unitCode: row.unit_code ?? product?.unitCode ?? null,
      requestedQuantity: requested.amount,
      producedQuantity: totals?.produced.amount ?? null,
      productionDifference: totals ? shownDifference(totals.produced, requested) : null,
      status: row.status,
      folio: row.folio,
      createdAt: isoOf(row.created_at),
      confirmedAt: row.confirmed_at === null ? null : isoOf(row.confirmed_at),
      progress: totals?.progress ?? null,
    };
  });
}

function summarizeInputs(
  planned: LineRecord[],
  used: Map<string, UsedInput> | null,
): InputSummary[] {
  const summary: InputSummary[] = planned.map((line) => {
    const total = used ? (used.get(line.productId)?.quantity ?? ZERO) : null;
    return {
      productId: line.productId,
      sku: line.sku,
      productName: line.productName,
      unitCode: line.unitCode,
      plannedQuantity: line.quantity,
      usedQuantity: total?.amount ?? null,
      consumptionDifference: total ? shownDifference(total, valueOf(line.quantity)) : null,
    };
  });
  const plannedIds = new Set(planned.map((line) => line.productId));
  for (const input of used?.values() ?? []) {
    if (!plannedIds.has(input.productId)) {
      summary.push({
        productId: input.productId,
        sku: input.sku,
        productName: input.productName,
        unitCode: input.unitCode,
        plannedQuantity: ZERO.amount,
        usedQuantity: input.quantity.amount,
        consumptionDifference: shownDifference(input.quantity, ZERO),
      });
    }
  }
  return summary;
}

async function findOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRow | undefined> {
  const rows = await tx.execute<OrderRow>(sql`
    ${ORDER_SELECT}
    where o.tenant_id = ${context.tenantId}::uuid and o.id = ${id}::uuid
  `);
  return rows[0];
}

/** Orden de una sucursal asignada a la cuenta. Cualquier otra responde como inexistente (regla 2). */
export async function loadVisibleOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  options: { lock?: boolean; missing?: string } = {},
): Promise<OrderRow> {
  if (options.lock) {
    // Sentencia aparte: la lectura siguiente ya ve lo que confirmó quien tenía la fila.
    await tx.execute(sql`
      select id from manufacturing_orders
      where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
      for update
    `);
  }
  const row = await findOrder(tx, context, id);
  if (!row || !(await assignedBranchIds(tx, context)).includes(row.branch_id)) {
    throw new AppError(404, "not_found", options.missing ?? "La orden no existe.");
  }
  return row;
}

/** Primer bloqueo de toda operación sobre la orden o sus reportes (SPEC §3.7). */
export async function lockOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRow> {
  await requireManufacturingActive(tx, context);
  const row = await loadVisibleOrder(tx, context, id, { lock: true });
  requireDocumentBranch(context, row.branch_id);
  return row;
}

async function orderRecord(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRecord> {
  const row = await findOrder(tx, context, id);
  const [item] = row ? await mapOrders(tx, context, [row]) : [];
  if (!row || !item) {
    throw new AppError(404, "not_found", "La orden no existe.");
  }
  const names = await userNames(tx, context, [row.created_by]);
  const lines = (await readLines(tx, context, "order", [row.id])).get(row.id) ?? [];
  const used =
    row.status === "confirmado"
      ? ((await readUsedInputs(tx, context, [row.id])).get(row.id) ?? new Map<string, UsedInput>())
      : null;
  return {
    ...item,
    notes: row.notes,
    authorName: names.get(row.created_by) ?? null,
    lines,
    inputs: summarizeInputs(lines, used),
  };
}

export async function listOrders(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: OrderItem[]; next_cursor: string | null }> {
  await requireManufacturingActive(tx, context);
  const branches = uuidList(await assignedBranchIds(tx, context));
  const rows = await tx.execute<OrderRow>(sql`
    ${ORDER_SELECT}
    where o.tenant_id = ${context.tenantId}::uuid
      and o.branch_id in (${branches})
      and (${input.cursor || null}::uuid is null or o.id < ${input.cursor || null}::uuid)
    order by o.id desc
    limit ${input.limit + 1}
  `);
  const page = pageOf([...rows], input.limit);
  return { items: await mapOrders(tx, context, page.items), next_cursor: page.next_cursor };
}

export async function getOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRecord> {
  await requireManufacturingActive(tx, context);
  await loadVisibleOrder(tx, context, id);
  return orderRecord(tx, context, id);
}

async function prepareOrder(tx: TenantTx, context: TenantContext, input: OrderInput) {
  const requested = acceptQuantity(input.requestedQuantity);
  const notes = optionalText(input.notes);
  const product = await requireProduct(tx, context, input.productId);
  if (!product.manufacturable) {
    throw new AppError(
      400,
      "bad_request",
      `${product.sku} pertenece a una clasificación que no permite fabricación.`,
    );
  }
  return {
    productId: product.id,
    requested,
    notes,
    lines: await prepareLines(tx, context, product.id, input.lines),
  };
}

export async function createOrder(
  tx: TenantTx,
  context: TenantContext,
  input: OrderInput,
): Promise<OrderRecord> {
  await requireManufacturingActive(tx, context);
  const order = await prepareOrder(tx, context, input);
  const id = uuidv7();
  await tx.execute(sql`
    insert into manufacturing_orders (
      id, tenant_id, branch_id, product_id, requested_quantity, requested_quantity_scale, notes,
      status, created_by, created_at, updated_by, updated_at
    ) values (
      ${id}::uuid, ${context.tenantId}::uuid, ${context.branchId ?? null}::uuid,
      ${order.productId}::uuid, ${order.requested.amount}::numeric,
      ${order.requested.writtenScale}, ${order.notes}, 'borrador',
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  await replaceLines(tx, context, "order", id, order.lines);
  await AuditService.record(tx, context, {
    action: "manufacturing_order.created",
    entity: "manufacturing_order",
    entityId: id,
    metadata: { productId: order.productId, status: "borrador", lines: order.lines.length },
  });
  return orderRecord(tx, context, id);
}

async function lockDraftOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  verb: string,
): Promise<OrderRow> {
  const row = await lockOrder(tx, context, id);
  if (row.status !== "borrador") {
    throw new AppError(409, "conflict", `Solo un borrador se puede ${verb}.`);
  }
  return row;
}

export async function updateDraftOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: OrderInput,
): Promise<OrderRecord> {
  await lockDraftOrder(tx, context, id, "editar");
  const order = await prepareOrder(tx, context, input);
  await tx.execute(sql`
    update manufacturing_orders
    set product_id = ${order.productId}::uuid,
        requested_quantity = ${order.requested.amount}::numeric,
        requested_quantity_scale = ${order.requested.writtenScale},
        notes = ${order.notes},
        updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await replaceLines(tx, context, "order", id, order.lines);
  await AuditService.record(tx, context, {
    action: "manufacturing_order.updated",
    entity: "manufacturing_order",
    entityId: id,
    metadata: { productId: order.productId, status: "borrador", lines: order.lines.length },
  });
  return orderRecord(tx, context, id);
}

export async function confirmOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRecord> {
  const order = await lockDraftOrder(tx, context, id, "confirmar");
  const product = await requireProduct(tx, context, order.product_id);
  if (!product.manufacturable) {
    throw new AppError(
      400,
      "bad_request",
      `${product.sku} pertenece a una clasificación que no permite fabricación.`,
    );
  }
  const lines = await freezeLines(tx, context, "order", order.id, product.id);
  if (lines.length === 0) {
    throw new AppError(400, "bad_request", "Agrega al menos un insumo previsto para confirmar la orden.");
  }
  // La serie se bloquea al final (000A §5 punto 5).
  const { folio } = await FolioService.issue(tx, context, {
    documentType: MANUFACTURING_DOCUMENT_TYPES.order,
  });
  try {
    await tx.execute(sql`
      update manufacturing_orders
      set status = 'confirmado', sku = ${product.sku}, product_name = ${product.name},
          unit_code = ${product.unitCode}, folio = ${folio},
          confirmed_at = clock_timestamp(), updated_by = ${context.userId}::uuid, updated_at = now()
      where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
    `);
  } catch (error) {
    if (isUniqueViolation(error, "manufacturing_orders_folio_uidx")) {
      // La transacción se revierte completa: la serie no avanza.
      throw new AppError(
        409,
        "conflict",
        `El folio ${folio} ya existe en otra orden de la empresa. Pide a Administración que use otro prefijo en la serie de esta sucursal.`,
      );
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "manufacturing_order.confirmed",
    entity: "manufacturing_order",
    entityId: id,
    metadata: { previousStatus: "borrador", status: "confirmado", folio, lines: lines.length },
  });
  return orderRecord(tx, context, id);
}

export async function discardOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRecord> {
  await lockDraftOrder(tx, context, id, "descartar");
  await tx.execute(sql`
    update manufacturing_orders
    set status = 'descartado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "manufacturing_order.discarded",
    entity: "manufacturing_order",
    entityId: id,
    metadata: { previousStatus: "borrador", status: "descartado" },
  });
  return orderRecord(tx, context, id);
}

/** Folios que impiden anular: reportes confirmados y, con Almacén activo, movimientos vigentes. */
async function blockingFolios(
  tx: TenantTx,
  context: TenantContext,
  order: OrderRow,
): Promise<{ reports: string[]; movements: string[] }> {
  const reports = await tx.execute<{ folio: string }>(sql`
    select folio from manufacturing_reports
    where tenant_id = ${context.tenantId}::uuid
      and order_id = ${order.id}::uuid
      and status = 'confirmado'
    order by id
  `);
  let movements: string[] = [];
  if (order.folio && (await ModuleRegistryService.isActive(tx, context, "inventory"))) {
    const found = await InventoryService.listMovementsByOrigin(tx, context, {
      originType: MANUFACTURING_ORIGIN_TYPE,
      originFolio: order.folio,
    });
    movements = found
      .filter((item) => item.status === "confirmado" && item.movementType !== "contra-movimiento")
      .map((item) => item.folio);
  }
  return { reports: reports.map((row) => row.folio), movements };
}

export async function voidOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  reason: string,
): Promise<OrderRecord> {
  const order = await lockOrder(tx, context, id);
  const motive = requireMotive(reason);
  if (order.status !== "confirmado") {
    throw new AppError(409, "conflict", "Solo una orden confirmada se puede anular.");
  }
  const { reports, movements } = await blockingFolios(tx, context, order);
  const blockers = [
    reports.length > 0 ? `reportes confirmados: ${reports.join(", ")}` : "",
    movements.length > 0 ? `movimientos de almacén vigentes: ${movements.join(", ")}` : "",
  ].filter(Boolean);
  if (blockers.length > 0) {
    throw new AppError(
      409,
      "conflict",
      `No se puede anular la orden. Anula antes ${blockers.join("; ")}.`,
    );
  }
  await tx.execute(sql`select set_config('app.void_reason', ${motive}, true)`);
  await tx.execute(sql`
    update manufacturing_orders
    set status = 'anulado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "manufacturing_order.voided",
    entity: "manufacturing_order",
    entityId: id,
    reason: motive,
    metadata: { previousStatus: "confirmado", status: "anulado", folio: order.folio },
  });
  return orderRecord(tx, context, id);
}
