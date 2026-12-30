import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { FolioService } from "@/core/folios/issue";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { uuidv7 } from "@/core/ids";
import { REPAIR_DOCUMENT_TYPES } from "../manifest";
import { isoOf, optionalText, requireMotive } from "../values";
import { requireDocumentBranch, requireRepairsActive, userNames } from "./access";
import {
  freezeLines,
  prepareLines,
  readLines,
  replaceLines,
  type LineInput,
  type LineRecord,
} from "./lines";
import { loadVisibleOrder, lockOrder, type OrderRow } from "./orders";

export type ReportInput = {
  workDone?: string | null;
  result?: string | null;
  lines: LineInput[];
};

export type ReportRecord = {
  id: string;
  orderId: string;
  branchId: string;
  workDone: string | null;
  result: string | null;
  status: string;
  folio: string | null;
  createdAt: string;
  confirmedAt: string | null;
  authorName: string | null;
  lines: LineRecord[];
};

type ReportRow = {
  id: string;
  branch_id: string;
  order_id: string;
  work_done: string | null;
  result: string | null;
  status: string;
  folio: string | null;
  confirmed_at: Date | string | null;
  created_by: string;
  created_at: Date | string;
};

const MISSING = "El reporte no existe.";

const REPORT_COLUMNS = sql`
  id, branch_id, order_id, work_done, result, status, folio, confirmed_at, created_by, created_at
`;

async function mapReports(
  tx: TenantTx,
  context: TenantContext,
  rows: ReportRow[],
): Promise<ReportRecord[]> {
  const names = await userNames(tx, context, rows.map((row) => row.created_by));
  const records: ReportRecord[] = [];
  for (const row of rows) {
    records.push({
      id: row.id,
      orderId: row.order_id,
      branchId: row.branch_id,
      workDone: row.work_done,
      result: row.result,
      status: row.status,
      folio: row.folio,
      createdAt: isoOf(row.created_at),
      confirmedAt: row.confirmed_at === null ? null : isoOf(row.confirmed_at),
      authorName: names.get(row.created_by) ?? null,
      lines: await readLines(tx, context, row.id),
    });
  }
  return records;
}

async function findReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  lock = false,
): Promise<ReportRow> {
  const rows = await tx.execute<ReportRow>(sql`
    select ${REPORT_COLUMNS}
    from repair_reports
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
    ${lock ? sql`for update` : sql``}
  `);
  if (!rows[0]) {
    throw new AppError(404, "not_found", MISSING);
  }
  return rows[0];
}

async function reportRecord(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<ReportRecord> {
  const [record] = await mapReports(tx, context, [await findReport(tx, context, id)]);
  if (!record) {
    throw new AppError(404, "not_found", MISSING);
  }
  return record;
}

/** Bloquea primero la orden y luego el reporte (SPEC §3.7). */
async function lockReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<{ order: OrderRow; report: ReportRow }> {
  await requireRepairsActive(tx, context);
  const { order_id: orderId } = await findReport(tx, context, id);
  const order = await loadVisibleOrder(tx, context, orderId, { lock: true, missing: MISSING });
  const report = await findReport(tx, context, id, true);
  requireDocumentBranch(context, report.branch_id);
  return { order, report };
}

function requireDraft(report: ReportRow, verb: string): void {
  if (report.status !== "borrador") {
    throw new AppError(409, "conflict", `Solo un borrador se puede ${verb}.`);
  }
}

/** Los reportes se capturan y confirman sobre una orden confirmada y sin entregar (reglas 7 y 9). */
function requireOpenOrder(order: OrderRow): void {
  if (order.status !== "confirmado") {
    throw new AppError(409, "conflict", "La orden debe estar confirmada para operar sus reportes.");
  }
  if (order.delivery_id) {
    throw new AppError(
      409,
      "conflict",
      "El equipo ya se entregó. Si regresa al taller, abre otra orden.",
    );
  }
}

export async function listReports(
  tx: TenantTx,
  context: TenantContext,
  orderId: string,
  input: { limit: number; cursor?: string },
): Promise<{ items: ReportRecord[]; next_cursor: string | null }> {
  await requireRepairsActive(tx, context);
  await loadVisibleOrder(tx, context, orderId);
  const rows = await tx.execute<ReportRow>(sql`
    select ${REPORT_COLUMNS}
    from repair_reports
    where tenant_id = ${context.tenantId}::uuid
      and order_id = ${orderId}::uuid
      and (${input.cursor ?? null}::uuid is null or id < ${input.cursor ?? null}::uuid)
    order by id desc
    limit ${input.limit + 1}
  `);
  const page = pageOf([...rows], input.limit);
  return { items: await mapReports(tx, context, page.items), next_cursor: page.next_cursor };
}

export async function getReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<ReportRecord> {
  await requireRepairsActive(tx, context);
  const { order_id: orderId } = await findReport(tx, context, id);
  await loadVisibleOrder(tx, context, orderId, { missing: MISSING });
  return reportRecord(tx, context, id);
}

/** Un borrador puede quedar sin trabajo o resultado; confirmar los exige (regla 9). */
async function prepareReport(tx: TenantTx, context: TenantContext, input: ReportInput) {
  const result = optionalText(input.result);
  if (result !== null && result !== "pendiente" && result !== "terminado") {
    throw new AppError(400, "bad_request", "El resultado debe ser pendiente o terminado.");
  }
  return {
    result,
    workDone: optionalText(input.workDone),
    lines: await prepareLines(tx, context, input.lines),
  };
}

export async function createReport(
  tx: TenantTx,
  context: TenantContext,
  orderId: string,
  input: ReportInput,
): Promise<ReportRecord> {
  const order = await lockOrder(tx, context, orderId);
  requireOpenOrder(order);
  const report = await prepareReport(tx, context, input);
  const id = uuidv7();
  await tx.execute(sql`
    insert into repair_reports (
      id, tenant_id, branch_id, order_id, work_done, result, status,
      created_by, created_at, updated_by, updated_at
    ) values (
      ${id}::uuid, ${context.tenantId}::uuid, ${order.branch_id}::uuid, ${order.id}::uuid,
      ${report.workDone}, ${report.result}, 'borrador',
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  await replaceLines(tx, context, id, report.lines);
  await AuditService.record(tx, context, {
    action: "repair_report.created",
    entity: "repair_report",
    entityId: id,
    metadata: { orderId: order.id, lines: report.lines.length },
  });
  return reportRecord(tx, context, id);
}

export async function updateDraftReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: ReportInput,
): Promise<ReportRecord> {
  const { order, report: current } = await lockReport(tx, context, id);
  requireDraft(current, "editar");
  requireOpenOrder(order);
  const report = await prepareReport(tx, context, input);
  await tx.execute(sql`
    update repair_reports
    set work_done = ${report.workDone}, result = ${report.result},
        updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await replaceLines(tx, context, id, report.lines);
  await AuditService.record(tx, context, {
    action: "repair_report.updated",
    entity: "repair_report",
    entityId: id,
    metadata: { orderId: order.id, lines: report.lines.length },
  });
  return reportRecord(tx, context, id);
}

export async function confirmReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<ReportRecord> {
  const { order, report } = await lockReport(tx, context, id);
  requireDraft(report, "confirmar");
  requireOpenOrder(order);
  if (!report.work_done || !report.result) {
    throw new AppError(400, "bad_request", "Faltan el trabajo realizado o el resultado.");
  }
  await freezeLines(tx, context, id);
  // La serie se bloquea al final (000A §5 punto 5).
  const { folio } = await FolioService.issue(tx, context, {
    documentType: REPAIR_DOCUMENT_TYPES.report,
  });
  // Con la orden bloqueada, la hora de cada confirmación es posterior a la del reporte anterior.
  await tx.execute(sql`
    update repair_reports
    set status = 'confirmado', folio = ${folio}, confirmed_at = clock_timestamp(),
        updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "repair_report.confirmed",
    entity: "repair_report",
    entityId: id,
    metadata: {
      previousStatus: "borrador",
      status: "confirmado",
      folio,
      orderId: order.id,
      result: report.result,
    },
  });
  return reportRecord(tx, context, id);
}

/** También procede si la orden ya se anuló (regla 10). */
export async function discardReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<ReportRecord> {
  const { order, report } = await lockReport(tx, context, id);
  requireDraft(report, "descartar");
  await tx.execute(sql`
    update repair_reports
    set status = 'descartado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "repair_report.discarded",
    entity: "repair_report",
    entityId: id,
    metadata: { orderId: order.id },
  });
  return reportRecord(tx, context, id);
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
  if (order.delivery_id) {
    throw new AppError(409, "conflict", "El equipo ya se entregó. Anula antes la entrega.");
  }
  await tx.execute(sql`select set_config('app.void_reason', ${motive}, true)`);
  await tx.execute(sql`
    update repair_reports
    set status = 'anulado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "repair_report.voided",
    entity: "repair_report",
    entityId: id,
    reason: motive,
    metadata: { folio: report.folio, orderId: order.id },
  });
  return reportRecord(tx, context, id);
}
