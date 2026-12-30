import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { FolioService } from "@/core/folios/issue";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { uuidv7 } from "@/core/ids";
import { FIELD_SERVICE_DOCUMENT_TYPES, NO_DAYS_MESSAGE } from "../manifest";
import { isoOf, optionalText, requireMotive, withinOccurredWindow } from "../values";
import {
  hasPermission,
  requireDocumentBranch,
  requireFieldServiceActive,
  userNames,
} from "./access";
import { consumeDay, hasUsableDays, returnDay } from "./days";
import {
  findPartyName,
  freezeLines,
  prepareLines,
  readLines,
  replaceLines,
  type LineInput,
  type LineRecord,
} from "./lines";
import { loadVisibleOrder, type OrderRow } from "./orders";

export type ReportInput = {
  occurredAt: string;
  workDone?: string | null;
  result?: string | null;
  observations?: string | null;
  receivedByName?: string | null;
  lines: LineInput[];
};

export type ReportItem = {
  id: string;
  orderId: string;
  occurredAt: string;
  result: string | null;
  status: string;
  folio: string | null;
  confirmedAt: string | null;
  authorId: string;
  authorName: string | null;
};

export type ReportRecord = ReportItem & {
  branchId: string;
  orderFolio: string | null;
  partyName: string | null;
  /** La cuenta es autora y sigue siendo responsable de la orden. */
  operable: boolean;
  workDone: string | null;
  observations: string | null;
  receivedByName: string | null;
  lines: LineRecord[];
};

type ReportRow = {
  id: string;
  branch_id: string;
  order_id: string;
  occurred_at: Date | string;
  work_done: string | null;
  result: string | null;
  observations: string | null;
  received_by_name: string | null;
  status: string;
  folio: string | null;
  confirmed_at: Date | string | null;
  created_by: string;
};

const MISSING = "El reporte no existe.";

const REPORT_COLUMNS = sql`
  id, branch_id, order_id, occurred_at, work_done, result, observations, received_by_name,
  status, folio, confirmed_at, created_by
`;

function mapReport(row: ReportRow, names: Map<string, string>): ReportItem {
  return {
    id: row.id,
    orderId: row.order_id,
    occurredAt: isoOf(row.occurred_at),
    result: row.result,
    status: row.status,
    folio: row.folio,
    confirmedAt: row.confirmed_at === null ? null : isoOf(row.confirmed_at),
    authorId: row.created_by,
    authorName: names.get(row.created_by) ?? null,
  };
}

async function findReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  lock = false,
): Promise<ReportRow> {
  const rows = await tx.execute<ReportRow>(sql`
    select ${REPORT_COLUMNS}
    from service_reports
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
    ${lock ? sql`for update` : sql``}
  `);
  if (!rows[0]) {
    throw new AppError(404, "not_found", MISSING);
  }
  return rows[0];
}

/** Bloquea primero la orden y luego el reporte (SPEC §3.7). */
async function lockReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<{ order: OrderRow; report: ReportRow }> {
  await requireFieldServiceActive(tx, context);
  const { order_id: orderId } = await findReport(tx, context, id);
  const order = await loadVisibleOrder(tx, context, orderId, { lock: true, missing: MISSING });
  const report = await findReport(tx, context, id, true);
  requireDocumentBranch(context, report.branch_id);
  return { order, report };
}

function isOperable(context: TenantContext, order: OrderRow, report: ReportRow): boolean {
  return report.created_by === context.userId && order.technician_id === context.userId;
}

function requireOperable(context: TenantContext, order: OrderRow, report: ReportRow): void {
  if (!isOperable(context, order, report)) {
    throw new AppError(
      403,
      "forbidden",
      "Solo el técnico que capturó el reporte y sigue siendo responsable de la orden puede operarlo.",
    );
  }
}

function requireDraft(report: ReportRow, verb: string): void {
  if (report.status !== "borrador") {
    throw new AppError(409, "conflict", `Solo un borrador se puede ${verb}.`);
  }
}

function requireConfirmedOrder(order: OrderRow): void {
  if (order.status !== "confirmado") {
    throw new AppError(409, "conflict", "La orden debe estar confirmada para capturar reportes.");
  }
}

async function recordOf(
  tx: TenantTx,
  context: TenantContext,
  order: OrderRow,
  id: string,
): Promise<ReportRecord> {
  const row = await findReport(tx, context, id);
  const names = await userNames(tx, context, [row.created_by]);
  return {
    ...mapReport(row, names),
    branchId: row.branch_id,
    orderFolio: order.folio,
    partyName: order.party_name ?? (await findPartyName(tx, context, order.party_id)),
    operable: isOperable(context, order, row),
    workDone: row.work_done,
    observations: row.observations,
    receivedByName: row.received_by_name,
    lines: await readLines(tx, context, "report", id),
  };
}

export async function listReports(
  tx: TenantTx,
  context: TenantContext,
  orderId: string,
  input: { limit: number; cursor?: string },
): Promise<{ items: ReportItem[]; next_cursor: string | null }> {
  await requireFieldServiceActive(tx, context);
  await loadVisibleOrder(tx, context, orderId);
  const rows = await tx.execute<ReportRow>(sql`
    select ${REPORT_COLUMNS}
    from service_reports
    where tenant_id = ${context.tenantId}::uuid
      and order_id = ${orderId}::uuid
      and (${input.cursor ?? null}::uuid is null or id < ${input.cursor ?? null}::uuid)
    order by id desc
    limit ${input.limit + 1}
  `);
  const names = await userNames(tx, context, rows.map((row) => row.created_by));
  return pageOf(rows.map((row) => mapReport(row, names)), input.limit);
}

export async function getReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<ReportRecord> {
  await requireFieldServiceActive(tx, context);
  const { order_id: orderId } = await findReport(tx, context, id);
  const order = await loadVisibleOrder(tx, context, orderId, { missing: MISSING });
  return recordOf(tx, context, order, id);
}

/** Un borrador puede quedar sin trabajo o resultado; confirmar los exige (regla 13). */
async function prepareReport(
  tx: TenantTx,
  context: TenantContext,
  order: OrderRow,
  input: ReportInput,
) {
  const result = optionalText(input.result);
  if (result !== null && result !== "resuelto" && result !== "pendiente") {
    throw new AppError(400, "bad_request", "El resultado debe ser resuelto o pendiente.");
  }
  const occurredAt = isoOf(input.occurredAt);
  if (!(await hasUsableDays(tx, context, order.party_id, occurredAt))) {
    throw new AppError(409, "conflict", NO_DAYS_MESSAGE);
  }
  return {
    occurredAt,
    result,
    workDone: optionalText(input.workDone),
    observations: optionalText(input.observations),
    receivedByName: optionalText(input.receivedByName),
    lines: await prepareLines(tx, context, input.lines),
  };
}

export async function createReport(
  tx: TenantTx,
  context: TenantContext,
  orderId: string,
  input: ReportInput,
): Promise<ReportRecord> {
  await requireFieldServiceActive(tx, context);
  const order = await loadVisibleOrder(tx, context, orderId, { lock: true });
  requireDocumentBranch(context, order.branch_id);
  if (order.technician_id !== context.userId) {
    throw new AppError(
      403,
      "forbidden",
      "Solo el técnico responsable de la orden puede capturar sus reportes.",
    );
  }
  requireConfirmedOrder(order);
  const report = await prepareReport(tx, context, order, input);
  const id = uuidv7();
  await tx.execute(sql`
    insert into service_reports (
      id, tenant_id, branch_id, order_id, occurred_at, work_done, result, observations,
      received_by_name, status, created_by, created_at, updated_by, updated_at
    ) values (
      ${id}::uuid, ${context.tenantId}::uuid, ${order.branch_id}::uuid, ${order.id}::uuid,
      ${report.occurredAt}::timestamptz, ${report.workDone}, ${report.result},
      ${report.observations}, ${report.receivedByName}, 'borrador',
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  await replaceLines(tx, context, "report", id, report.lines);
  await AuditService.record(tx, context, {
    action: "service_report.created",
    entity: "service_report",
    entityId: id,
    metadata: { orderId: order.id, occurredAt: report.occurredAt, lines: report.lines.length },
  });
  return recordOf(tx, context, order, id);
}

export async function updateDraftReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: ReportInput,
): Promise<ReportRecord> {
  const { order, report: current } = await lockReport(tx, context, id);
  requireOperable(context, order, current);
  requireDraft(current, "editar");
  requireConfirmedOrder(order);
  const report = await prepareReport(tx, context, order, input);
  await tx.execute(sql`
    update service_reports
    set occurred_at = ${report.occurredAt}::timestamptz, work_done = ${report.workDone},
        result = ${report.result}, observations = ${report.observations},
        received_by_name = ${report.receivedByName},
        updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await replaceLines(tx, context, "report", id, report.lines);
  await AuditService.record(tx, context, {
    action: "service_report.updated",
    entity: "service_report",
    entityId: id,
    metadata: { occurredAt: report.occurredAt, lines: report.lines.length },
  });
  return recordOf(tx, context, order, id);
}

/** Fecha del servidor en milisegundos, la misma precisión con la que se captura la del hecho. */
async function serverNow(tx: TenantTx): Promise<string> {
  const rows = await tx.execute<{ now: Date | string }>(
    sql`select date_trunc('milliseconds', clock_timestamp()) as now`,
  );
  return isoOf(rows[0]?.now ?? "");
}

export async function confirmReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<ReportRecord> {
  const { order, report } = await lockReport(tx, context, id);
  requireOperable(context, order, report);
  requireDraft(report, "confirmar");
  requireConfirmedOrder(order);
  if (!report.work_done || !report.result) {
    throw new AppError(400, "bad_request", "Faltan el trabajo realizado o el resultado.");
  }
  const occurredAt = isoOf(report.occurred_at);
  await freezeLines(tx, context, "report", id);
  const used = await consumeDay(tx, context, {
    partyId: order.party_id,
    reportId: id,
    occurredAt,
  });
  const confirmedAt = await serverNow(tx);
  if (!withinOccurredWindow(occurredAt, confirmedAt)) {
    throw new AppError(
      400,
      "bad_request",
      "La fecha del hecho no puede ser futura ni anterior a 7 días.",
    );
  }
  // La serie se bloquea al final, con los días ya descontados (000A §5 punto 5).
  const { folio } = await FolioService.issue(tx, context, {
    documentType: FIELD_SERVICE_DOCUMENT_TYPES.report,
  });
  await tx.execute(sql`
    update service_reports
    set status = 'confirmado', folio = ${folio}, confirmed_at = ${confirmedAt}::timestamptz,
        updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "service_report.confirmed",
    entity: "service_report",
    entityId: id,
    metadata: {
      previousStatus: "borrador",
      status: "confirmado",
      folio,
      occurredAt,
      confirmedAt,
      dayLoadId: used.loadId,
      dayLoadFolio: used.loadFolio,
    },
  });
  return recordOf(tx, context, order, id);
}

/**
 * El técnico descarta solo su borrador, mientras sea responsable. Uno ajeno exige además
 * `reports.void`, que por defecto solo tiene Administración (decisión de Luis, 29 de diciembre de 2026).
 */
export async function discardReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<ReportRecord> {
  const { order, report } = await lockReport(tx, context, id);
  if (
    !isOperable(context, order, report) &&
    !(await hasPermission(tx, context, "field_service.reports.void"))
  ) {
    requireOperable(context, order, report);
  }
  requireDraft(report, "descartar");
  await tx.execute(sql`
    update service_reports
    set status = 'descartado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "service_report.discarded",
    entity: "service_report",
    entityId: id,
    metadata: { orderId: order.id, authorId: report.created_by },
  });
  return recordOf(tx, context, order, id);
}

export async function voidReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  reason: string,
): Promise<ReportRecord> {
  const { order, report } = await lockReport(tx, context, id);
  const motive = requireMotive(reason);
  if (report.status !== "confirmado") {
    throw new AppError(409, "conflict", "Solo un reporte confirmado se puede anular.");
  }
  const returned = await returnDay(tx, context, id);
  await tx.execute(sql`select set_config('app.void_reason', ${motive}, true)`);
  await tx.execute(sql`
    update service_reports
    set status = 'anulado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "service_report.voided",
    entity: "service_report",
    entityId: id,
    reason: motive,
    metadata: { folio: report.folio, dayLoadId: returned.loadId },
  });
  return recordOf(tx, context, order, id);
}
