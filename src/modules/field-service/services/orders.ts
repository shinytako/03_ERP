import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { isUniqueViolation } from "@/core/db/unique";
import { FolioService } from "@/core/folios/issue";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { uuidv7 } from "@/core/ids";
import { getUser } from "@/core/master/users";
import { ModuleRegistryService } from "@/core/modules/registry";
import { InventoryService } from "@/modules/inventory/public";
import { PartnersService } from "@/modules/partners/public";
import { FIELD_SERVICE_DOCUMENT_TYPES } from "../manifest";
import { isoOf, optionalText, requireDate, requireMotive } from "../values";
import {
  assignedBranchIds,
  hasPermission,
  requireDocumentBranch,
  requireFieldServiceActive,
  userNames,
  uuidList,
} from "./access";
import { hasUsableDays, summarizeDays } from "./days";
import {
  findPartyName,
  freezeLines,
  prepareLines,
  readLines,
  replaceLines,
  type LineInput,
  type LineRecord,
} from "./lines";

export type OrderInput = {
  partyId: string;
  description: string;
  serviceAddress?: string | null;
  siteContact?: string | null;
  scheduledOn?: string | null;
  lines: LineInput[];
};

export type OrderItem = {
  id: string;
  branchId: string;
  partyId: string;
  partyName: string | null;
  scheduledOn: string | null;
  status: string;
  folio: string | null;
  confirmedAt: string | null;
  technicianId: string | null;
  technicianName: string | null;
  /** Se deduce del reporte confirmado más reciente; no se guarda. Nulo si la orden no está confirmada. */
  progress: "sin_visita" | "pendiente" | "resuelta" | null;
};

export type OrderRecord = OrderItem & {
  description: string;
  serviceAddress: string | null;
  siteContact: string | null;
  lines: LineRecord[];
  availableDays: string;
  /** Queda saldo para alguna fecha del hecho permitida. */
  hasUsableDays: boolean;
};

export type OrderRow = {
  id: string;
  branch_id: string;
  party_id: string;
  party_name: string | null;
  description: string;
  service_address: string | null;
  site_contact: string | null;
  scheduled_on: string | null;
  status: string;
  folio: string | null;
  confirmed_at: Date | string | null;
  technician_id: string | null;
  last_result: string | null;
};

const ORDER_SELECT = sql`
  select o.id, o.branch_id, o.party_id, o.party_name, o.description, o.service_address,
         o.site_contact, o.scheduled_on::text as scheduled_on, o.status, o.folio, o.confirmed_at,
         a.user_id as technician_id, v.result as last_result
  from service_orders o
  left join service_order_assignments a on a.order_id = o.id and a.revoked_at is null
  left join lateral (
    select r.result from service_reports r
    where r.tenant_id = o.tenant_id and r.order_id = o.id and r.status = 'confirmado'
    order by r.occurred_at desc, r.confirmed_at desc
    limit 1
  ) v on true
`;

function progressOf(row: OrderRow): OrderItem["progress"] {
  if (row.status !== "confirmado") {
    return null;
  }
  if (row.last_result === null) {
    return "sin_visita";
  }
  return row.last_result === "resuelto" ? "resuelta" : "pendiente";
}

async function mapOrders(
  tx: TenantTx,
  context: TenantContext,
  rows: OrderRow[],
): Promise<OrderItem[]> {
  const names = await userNames(tx, context, rows.map((row) => row.technician_id));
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
    scheduledOn: row.scheduled_on,
    status: row.status,
    folio: row.folio,
    confirmedAt: row.confirmed_at === null ? null : isoOf(row.confirmed_at),
    technicianId: row.technician_id,
    technicianName: row.technician_id ? (names.get(row.technician_id) ?? null) : null,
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

/**
 * Orden que la cuenta puede ver: de una sucursal asignada y, sin `orders.read_all`, solo si es su
 * responsable vigente. Una ajena responde como inexistente (regla 11).
 */
export async function loadVisibleOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  options: { lock?: boolean; missing?: string } = {},
): Promise<OrderRow> {
  if (options.lock) {
    await tx.execute(sql`
      select id from service_orders
      where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
      for update
    `);
  }
  const row = await findOrder(tx, context, id);
  const visible =
    row !== undefined &&
    (await assignedBranchIds(tx, context)).includes(row.branch_id) &&
    ((await hasPermission(tx, context, "field_service.orders.read_all")) ||
      (row.technician_id === context.userId &&
        (await hasPermission(tx, context, "field_service.orders.read"))));
  if (!visible) {
    throw new AppError(404, "not_found", options.missing ?? "La orden no existe.");
  }
  return row;
}

async function recordOf(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRecord> {
  const row = await findOrder(tx, context, id);
  const [item] = row ? await mapOrders(tx, context, [row]) : [];
  if (!row || !item) {
    throw new AppError(404, "not_found", "La orden no existe.");
  }
  const summaryOf = await summarizeDays(tx, context, [row.party_id]);
  return {
    ...item,
    description: row.description,
    serviceAddress: row.service_address,
    siteContact: row.site_contact,
    lines: await readLines(tx, context, "order", id),
    availableDays: summaryOf(row.party_id).available,
    hasUsableDays: await hasUsableDays(tx, context, row.party_id),
  };
}

export async function listOrders(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: OrderItem[]; next_cursor: string | null }> {
  await requireFieldServiceActive(tx, context);
  const branches = uuidList(await assignedBranchIds(tx, context));
  const all = await hasPermission(tx, context, "field_service.orders.read_all");
  const rows = await tx.execute<OrderRow>(sql`
    ${ORDER_SELECT}
    where o.tenant_id = ${context.tenantId}::uuid
      and o.branch_id in (${branches})
      and (${all}::boolean or a.user_id = ${context.userId}::uuid)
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
  await requireFieldServiceActive(tx, context);
  await loadVisibleOrder(tx, context, id);
  return recordOf(tx, context, id);
}

async function prepareOrder(tx: TenantTx, context: TenantContext, input: OrderInput) {
  const description = input.description.trim();
  if (!description) {
    throw new AppError(400, "bad_request", "La descripción del servicio es obligatoria.");
  }
  const party = await PartnersService.getActiveParty(tx, context, input.partyId);
  const scheduledOn = optionalText(input.scheduledOn);
  return {
    partyId: party.id,
    description,
    serviceAddress: optionalText(input.serviceAddress),
    siteContact: optionalText(input.siteContact),
    scheduledOn: scheduledOn === null ? null : requireDate(scheduledOn),
    lines: await prepareLines(tx, context, input.lines),
  };
}

export async function createOrder(
  tx: TenantTx,
  context: TenantContext,
  input: OrderInput,
): Promise<OrderRecord> {
  await requireFieldServiceActive(tx, context);
  const order = await prepareOrder(tx, context, input);
  const id = uuidv7();
  await tx.execute(sql`
    insert into service_orders (
      id, tenant_id, branch_id, party_id, description, service_address, site_contact, scheduled_on,
      status, created_by, created_at, updated_by, updated_at
    ) values (
      ${id}::uuid, ${context.tenantId}::uuid, ${context.branchId ?? null}::uuid,
      ${order.partyId}::uuid, ${order.description}, ${order.serviceAddress}, ${order.siteContact},
      ${order.scheduledOn}::date, 'borrador',
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  await replaceLines(tx, context, "order", id, order.lines);
  await AuditService.record(tx, context, {
    action: "service_order.created",
    entity: "service_order",
    entityId: id,
    metadata: { partyId: order.partyId, lines: order.lines.length },
  });
  return recordOf(tx, context, id);
}

async function lockOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRow> {
  await requireFieldServiceActive(tx, context);
  const row = await loadVisibleOrder(tx, context, id, { lock: true });
  requireDocumentBranch(context, row.branch_id);
  return row;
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
    update service_orders
    set party_id = ${order.partyId}::uuid, description = ${order.description},
        service_address = ${order.serviceAddress}, site_contact = ${order.siteContact},
        scheduled_on = ${order.scheduledOn}::date,
        updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await replaceLines(tx, context, "order", id, order.lines);
  await AuditService.record(tx, context, {
    action: "service_order.updated",
    entity: "service_order",
    entityId: id,
    metadata: { partyId: order.partyId, lines: order.lines.length },
  });
  return recordOf(tx, context, id);
}

export async function confirmOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRecord> {
  const order = await lockDraftOrder(tx, context, id, "confirmar");
  const party = await PartnersService.getActiveParty(tx, context, order.party_id);
  await freezeLines(tx, context, "order", id);
  // La serie se bloquea al final (000A §5 punto 5).
  const { folio } = await FolioService.issue(tx, context, {
    documentType: FIELD_SERVICE_DOCUMENT_TYPES.order,
  });
  try {
    await tx.execute(sql`
      update service_orders
      set status = 'confirmado', party_name = ${party.displayName}, folio = ${folio},
          confirmed_at = clock_timestamp(), updated_by = ${context.userId}::uuid, updated_at = now()
      where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
    `);
  } catch (error) {
    if (isUniqueViolation(error, "service_orders_folio_uidx")) {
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
    action: "service_order.confirmed",
    entity: "service_order",
    entityId: id,
    metadata: { previousStatus: "borrador", status: "confirmado", folio },
  });
  return recordOf(tx, context, id);
}

export async function discardOrder(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<OrderRecord> {
  await lockDraftOrder(tx, context, id, "descartar");
  await tx.execute(sql`
    update service_orders
    set status = 'descartado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "service_order.discarded",
    entity: "service_order",
    entityId: id,
  });
  return recordOf(tx, context, id);
}

/** Folios que impiden anular: reportes confirmados y, con Almacén activo, movimientos vigentes. */
async function blockingFolios(
  tx: TenantTx,
  context: TenantContext,
  order: OrderRow,
): Promise<{ reports: string[]; movements: string[] }> {
  const reports = await tx.execute<{ folio: string }>(sql`
    select folio from service_reports
    where tenant_id = ${context.tenantId}::uuid
      and order_id = ${order.id}::uuid
      and status = 'confirmado'
    order by id
  `);
  let movements: string[] = [];
  if (order.folio && (await ModuleRegistryService.isActive(tx, context, "inventory"))) {
    const found = await InventoryService.listMovementsByOrigin(tx, context, {
      originType: "field_service",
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
  if (reports.length > 0 || movements.length > 0) {
    const parts = [
      reports.length > 0 ? `reportes confirmados: ${reports.join(", ")}` : "",
      movements.length > 0 ? `movimientos de almacén vigentes: ${movements.join(", ")}` : "",
    ].filter(Boolean);
    throw new AppError(
      409,
      "conflict",
      `No se puede anular la orden. Anula antes ${parts.join(" y ")}.`,
    );
  }
  await tx.execute(sql`select set_config('app.void_reason', ${motive}, true)`);
  await tx.execute(sql`
    update service_orders
    set status = 'anulado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "service_order.voided",
    entity: "service_order",
    entityId: id,
    reason: motive,
    metadata: { folio: order.folio },
  });
  return recordOf(tx, context, id);
}

/** Deja un solo responsable vigente. Reasignar exige motivo y conserva la fila anterior (reglas 9 y 10). */
export async function assignTechnician(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: { userId: string; reason?: string | null },
): Promise<OrderRecord> {
  const order = await lockOrder(tx, context, id);
  if (order.status !== "borrador" && order.status !== "confirmado") {
    throw new AppError(409, "conflict", "Una orden anulada o descartada no recibe técnico.");
  }
  const user = await getUser(tx, context, input.userId);
  if (user.status !== "activo") {
    throw new AppError(409, "conflict", "La cuenta está bloqueada.");
  }
  if (!user.branchIds.includes(order.branch_id)) {
    throw new AppError(409, "conflict", "La cuenta no tiene asignada la sucursal de la orden.");
  }
  if (order.technician_id === user.id) {
    throw new AppError(409, "conflict", "Esa cuenta ya es la responsable de la orden.");
  }
  const previous = order.technician_id;
  const reason = previous ? requireMotive(input.reason) : optionalText(input.reason);
  if (previous) {
    await tx.execute(sql`
      update service_order_assignments
      set revoked_at = now(), updated_by = ${context.userId}::uuid, updated_at = now()
      where tenant_id = ${context.tenantId}::uuid
        and order_id = ${id}::uuid
        and revoked_at is null
    `);
  }
  await tx.execute(sql`
    insert into service_order_assignments (
      id, tenant_id, order_id, user_id, reason, created_by, created_at, updated_by, updated_at
    ) values (
      uuidv7(), ${context.tenantId}::uuid, ${id}::uuid, ${user.id}::uuid, ${reason},
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  await AuditService.record(tx, context, {
    action: previous ? "service_order.technician_reassigned" : "service_order.technician_assigned",
    entity: "service_order",
    entityId: id,
    reason,
    metadata: { previousUserId: previous, userId: user.id },
  });
  return recordOf(tx, context, id);
}
