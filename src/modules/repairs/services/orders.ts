import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { isUniqueViolation } from "@/core/db/unique";
import { FolioService } from "@/core/folios/issue";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { uuidv7 } from "@/core/ids";
import { ModuleRegistryService } from "@/core/modules/registry";
import { InventoryService } from "@/modules/inventory/public";
import { PartnersService } from "@/modules/partners/public";
import { REPAIR_DOCUMENT_TYPES, REPAIR_ORIGIN_TYPE } from "../manifest";
import { isoOf, optionalText, requireMotive, requireText } from "../values";
import {
  assignedBranchIds,
  requireDocumentBranch,
  requireRepairsActive,
  userNames,
  uuidList,
} from "./access";

export type OrderInput = {
  partyId: string;
  equipmentDescription: string;
  brand?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  reportedIssue: string;
};

export type OrderProgress = "sin_reporte" | "pendiente" | "terminada" | "entregada";

export type OrderItem = {
  id: string;
  branchId: string;
  partyId: string;
  partyName: string | null;
  equipmentDescription: string;
  serialNumber: string | null;
  status: string;
  folio: string | null;
  createdAt: string;
  confirmedAt: string | null;
  /** Se deduce de sus reportes y su entrega; no se guarda. Nulo si la orden no está confirmada. */
  progress: OrderProgress | null;
};

export type DeliveryRecord = {
  id: string;
  invoiceRef: string;
  deliveryMethod: string;
  deliveredAt: string;
  authorName: string | null;
};

export type OrderRecord = OrderItem & {
  brand: string | null;
  model: string | null;
  reportedIssue: string;
  authorName: string | null;
  /** Con un borrador de reporte abierto no se puede entregar (regla 12). */
  hasDraftReports: boolean;
  /** Entrega vigente. */
  delivery: DeliveryRecord | null;
};

export type OrderRow = {
  id: string;
  branch_id: string;
  party_id: string;
  party_name: string | null;
  equipment_description: string;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  reported_issue: string;
  status: string;
  folio: string | null;
  confirmed_at: Date | string | null;
  created_by: string;
  created_at: Date | string;
  last_result: string | null;
  has_draft_reports: boolean;
  delivery_id: string | null;
  invoice_ref: string | null;
  delivery_method: string | null;
  delivered_at: Date | string | null;
  delivered_by: string | null;
};

const ORDER_SELECT = sql`
  select o.id, o.branch_id, o.party_id, o.party_name, o.equipment_description, o.brand, o.model,
         o.serial_number, o.reported_issue, o.status, o.folio, o.confirmed_at, o.created_by,
         o.created_at, v.result as last_result,
         exists (
           select 1 from repair_reports b
           where b.tenant_id = o.tenant_id and b.order_id = o.id and b.status = 'borrador'
         ) as has_draft_reports,
         d.id as delivery_id, d.invoice_ref, d.delivery_method, d.delivered_at,
         d.created_by as delivered_by
  from repair_orders o
  left join repair_deliveries d
    on d.tenant_id = o.tenant_id and d.order_id = o.id and d.voided_at is null
  left join lateral (
    select r.result from repair_reports r
    where r.tenant_id = o.tenant_id and r.order_id = o.id and r.status = 'confirmado'
    order by r.confirmed_at desc, r.id desc
    limit 1
  ) v on true
`;

export function progressOf(row: OrderRow): OrderProgress | null {
  if (row.status !== "confirmado") {
    return null;
  }
  if (row.delivery_id !== null) {
    return "entregada";
  }
  if (row.last_result === null) {
    return "sin_reporte";
  }
  return row.last_result === "terminado" ? "terminada" : "pendiente";
}

/** Nombre del tercero para un borrador, que todavía no guarda copia. */
async function findPartyName(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
): Promise<string | null> {
  try {
    return (await PartnersService.getActiveParty(tx, context, partyId)).displayName;
  } catch (error) {
    if (error instanceof AppError) {
      return null;
    }
    throw error;
  }
}

async function mapOrders(
  tx: TenantTx,
  context: TenantContext,
  rows: OrderRow[],
): Promise<OrderItem[]> {
  const parties = new Map<string, string | null>();
  for (const row of rows) {
    if (row.party_name === null && !parties.has(row.party_id)) {
      parties.set(row.party_id, await findPartyName(tx, context, row.party_id));
    }
  }
  return rows.map((row) => ({
    id: row.id,
    branchId: row.branch_id,
    partyId: row.party_id,
    partyName: row.party_name ?? parties.get(row.party_id) ?? null,
    equipmentDescription: row.equipment_description,
    serialNumber: row.serial_number,
    status: row.status,
    folio: row.folio,
    createdAt: isoOf(row.created_at),
    confirmedAt: row.confirmed_at === null ? null : isoOf(row.confirmed_at),
    progress: progressOf(row),
  }));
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
      select id from repair_orders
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

/** Primer bloqueo de toda operación sobre la orden, sus reportes o su entrega (SPEC §3.7). */
export async function lockOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRow> {
  await requireRepairsActive(tx, context);
  const row = await loadVisibleOrder(tx, context, id, { lock: true });
  requireDocumentBranch(context, row.branch_id);
  return row;
}

export async function orderRecord(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRecord> {
  const row = await findOrder(tx, context, id);
  const [item] = row ? await mapOrders(tx, context, [row]) : [];
  if (!row || !item) {
    throw new AppError(404, "not_found", "La orden no existe.");
  }
  const names = await userNames(tx, context, [row.created_by, row.delivered_by]);
  return {
    ...item,
    brand: row.brand,
    model: row.model,
    reportedIssue: row.reported_issue,
    authorName: names.get(row.created_by) ?? null,
    hasDraftReports: row.has_draft_reports,
    delivery:
      row.delivery_id && row.delivered_at
        ? {
            id: row.delivery_id,
            invoiceRef: row.invoice_ref ?? "",
            deliveryMethod: row.delivery_method ?? "",
            deliveredAt: isoOf(row.delivered_at),
            authorName: names.get(row.delivered_by ?? "") ?? null,
          }
        : null,
  };
}

export async function listOrders(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: OrderItem[]; next_cursor: string | null }> {
  await requireRepairsActive(tx, context);
  const branches = uuidList(await assignedBranchIds(tx, context));
  const rows = await tx.execute<OrderRow>(sql`
    ${ORDER_SELECT}
    where o.tenant_id = ${context.tenantId}::uuid
      and o.branch_id in (${branches})
      and (${input.cursor ?? null}::uuid is null or o.id < ${input.cursor ?? null}::uuid)
    order by o.id desc
    limit ${input.limit + 1}
  `);
  return pageOf(await mapOrders(tx, context, rows), input.limit);
}

export async function getOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRecord> {
  await requireRepairsActive(tx, context);
  await loadVisibleOrder(tx, context, id);
  return orderRecord(tx, context, id);
}

async function prepareOrder(tx: TenantTx, context: TenantContext, input: OrderInput) {
  const equipmentDescription = requireText(
    input.equipmentDescription,
    "La descripción del equipo es obligatoria.",
  );
  const reportedIssue = requireText(input.reportedIssue, "La falla reportada es obligatoria.");
  const party = await PartnersService.getActiveParty(tx, context, input.partyId);
  return {
    partyId: party.id,
    equipmentDescription,
    reportedIssue,
    brand: optionalText(input.brand),
    model: optionalText(input.model),
    serialNumber: optionalText(input.serialNumber),
  };
}

export async function createOrder(
  tx: TenantTx,
  context: TenantContext,
  input: OrderInput,
): Promise<OrderRecord> {
  await requireRepairsActive(tx, context);
  const order = await prepareOrder(tx, context, input);
  const id = uuidv7();
  await tx.execute(sql`
    insert into repair_orders (
      id, tenant_id, branch_id, party_id, equipment_description, brand, model, serial_number,
      reported_issue, status, created_by, created_at, updated_by, updated_at
    ) values (
      ${id}::uuid, ${context.tenantId}::uuid, ${context.branchId ?? null}::uuid,
      ${order.partyId}::uuid, ${order.equipmentDescription}, ${order.brand}, ${order.model},
      ${order.serialNumber}, ${order.reportedIssue}, 'borrador',
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  await AuditService.record(tx, context, {
    action: "repair_order.created",
    entity: "repair_order",
    entityId: id,
    metadata: { partyId: order.partyId },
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
    update repair_orders
    set party_id = ${order.partyId}::uuid, equipment_description = ${order.equipmentDescription},
        brand = ${order.brand}, model = ${order.model}, serial_number = ${order.serialNumber},
        reported_issue = ${order.reportedIssue},
        updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "repair_order.updated",
    entity: "repair_order",
    entityId: id,
    metadata: { partyId: order.partyId },
  });
  return orderRecord(tx, context, id);
}

export async function confirmOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRecord> {
  const order = await lockDraftOrder(tx, context, id, "confirmar");
  const party = await PartnersService.getActiveParty(tx, context, order.party_id);
  // La serie se bloquea al final (000A §5 punto 5).
  const { folio } = await FolioService.issue(tx, context, {
    documentType: REPAIR_DOCUMENT_TYPES.order,
  });
  try {
    await tx.execute(sql`
      update repair_orders
      set status = 'confirmado', party_name = ${party.displayName}, folio = ${folio},
          confirmed_at = clock_timestamp(), updated_by = ${context.userId}::uuid, updated_at = now()
      where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
    `);
  } catch (error) {
    if (isUniqueViolation(error, "repair_orders_folio_uidx")) {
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
    action: "repair_order.confirmed",
    entity: "repair_order",
    entityId: id,
    metadata: { previousStatus: "borrador", status: "confirmado", folio },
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
    update repair_orders
    set status = 'descartado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "repair_order.discarded",
    entity: "repair_order",
    entityId: id,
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
    select folio from repair_reports
    where tenant_id = ${context.tenantId}::uuid
      and order_id = ${order.id}::uuid
      and status = 'confirmado'
    order by id
  `);
  let movements: string[] = [];
  if (order.folio && (await ModuleRegistryService.isActive(tx, context, "inventory"))) {
    const found = await InventoryService.listMovementsByOrigin(tx, context, {
      originType: REPAIR_ORIGIN_TYPE,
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
    order.delivery_id ? "la entrega vigente del equipo" : "",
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
    update repair_orders
    set status = 'anulado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "repair_order.voided",
    entity: "repair_order",
    entityId: id,
    reason: motive,
    metadata: { folio: order.folio },
  });
  return orderRecord(tx, context, id);
}
