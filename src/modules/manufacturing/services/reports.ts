import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { isUniqueViolation } from "@/core/db/unique";
import { FolioService } from "@/core/folios/issue";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { uuidv7 } from "@/core/ids";
import { MoneyService, type MoneyValue } from "@/core/money/service";
import { MANUFACTURING_DOCUMENT_TYPES } from "../manifest";
import { isPositive, isoOf, optionalText, quantityFromDb, requireMotive, ZERO } from "../values";
import { requireDocumentBranch, requireManufacturingActive, userNames } from "./access";
import {
  freezeLines,
  prepareLines,
  readLines,
  replaceLines,
  type LineInput,
  type LineRecord,
} from "./lines";
import { loadVisibleOrder, lockOrder, type OrderRow } from "./orders";
import { readProduction, readUsedInputs } from "./totals";

export type ReportInput = {
  reportType?: string | null;
  producedQuantity?: string | null;
  notes?: string | null;
  lines: LineInput[];
};

export type ReportRecord = {
  id: string;
  orderId: string;
  branchId: string;
  reportType: string | null;
  producedQuantity: string | null;
  notes: string | null;
  status: string;
  folio: string | null;
  createdAt: string;
  confirmedAt: string | null;
  authorName: string | null;
  lines: LineRecord[];
  /** Por qué un borrador de una orden abierta todavía no se puede confirmar. */
  confirmBlocker: string | null;
};

type ReportRow = {
  id: string;
  branch_id: string;
  order_id: string;
  report_type: string | null;
  produced_quantity: string | null;
  produced_quantity_scale: number | null;
  notes: string | null;
  status: string;
  folio: string | null;
  confirmed_at: Date | string | null;
  created_by: string;
  created_at: Date | string;
  other_drafts: boolean;
};

const MISSING = "El reporte no existe.";
const FINISHED = "La orden ya está terminada. Para corregirla, anula antes su reporte final.";

const REPORT_COLUMNS = sql`
  r.id, r.branch_id, r.order_id, r.report_type, r.produced_quantity, r.produced_quantity_scale,
  r.notes, r.status, r.folio, r.confirmed_at, r.created_by, r.created_at,
  exists (
    select 1 from manufacturing_reports b
    where b.tenant_id = r.tenant_id and b.order_id = r.order_id
      and b.status = 'borrador' and b.id <> r.id
  ) as other_drafts
`;

function producedOf(row: ReportRow): MoneyValue | null {
  return row.produced_quantity === null || row.produced_quantity_scale === null
    ? null
    : quantityFromDb(row.produced_quantity, row.produced_quantity_scale);
}

/** Datos y condiciones para confirmar (reglas 10, 13 y 15). */
function confirmBlocker(row: ReportRow, lineCount: number): AppError | null {
  const produced = producedOf(row);
  if (!row.report_type || !produced) {
    return new AppError(400, "bad_request", "Faltan el tipo de reporte o la cantidad producida.");
  }
  if (row.report_type === "parcial" && !isPositive(produced) && lineCount === 0) {
    return new AppError(
      400,
      "bad_request",
      "Un reporte parcial con cantidad producida cero necesita al menos un insumo usado.",
    );
  }
  if (row.report_type === "final" && row.other_drafts) {
    return new AppError(
      409,
      "conflict",
      "La orden tiene otro borrador de reporte. Confírmalo o descártalo antes de confirmar el reporte final.",
    );
  }
  return null;
}

async function mapReports(
  tx: TenantTx,
  context: TenantContext,
  order: OrderRow,
  rows: ReportRow[],
): Promise<ReportRecord[]> {
  const names = await userNames(tx, context, rows.map((row) => row.created_by));
  const linesByReport = await readLines(tx, context, "report", rows.map((row) => row.id));
  const open = order.status === "confirmado" && !order.finished;
  return rows.map((row) => {
    const lines = linesByReport.get(row.id) ?? [];
    return {
      id: row.id,
      orderId: row.order_id,
      branchId: row.branch_id,
      reportType: row.report_type,
      producedQuantity: producedOf(row)?.amount ?? null,
      notes: row.notes,
      status: row.status,
      folio: row.folio,
      createdAt: isoOf(row.created_at),
      confirmedAt: row.confirmed_at === null ? null : isoOf(row.confirmed_at),
      authorName: names.get(row.created_by) ?? null,
      lines,
      confirmBlocker:
        open && row.status === "borrador"
          ? (confirmBlocker(row, lines.length)?.message ?? null)
          : null,
    };
  });
}

async function findReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  lock = false,
): Promise<ReportRow> {
  const rows = await tx.execute<ReportRow>(sql`
    select ${REPORT_COLUMNS}
    from manufacturing_reports r
    where r.tenant_id = ${context.tenantId}::uuid and r.id = ${id}::uuid
    ${lock ? sql`for update of r` : sql``}
  `);
  if (!rows[0]) {
    throw new AppError(404, "not_found", MISSING);
  }
  return rows[0];
}

async function reportRecord(
  tx: TenantTx,
  context: TenantContext,
  order: OrderRow,
  id: string,
): Promise<ReportRecord> {
  const [record] = await mapReports(tx, context, order, [await findReport(tx, context, id)]);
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
  await requireManufacturingActive(tx, context);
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

/** Los reportes se capturan y confirman sobre una orden confirmada y sin terminar (reglas 9 y 13). */
function requireOpenOrder(order: OrderRow): void {
  if (order.status !== "confirmado") {
    throw new AppError(409, "conflict", "La orden debe estar confirmada para operar sus reportes.");
  }
  if (order.finished) {
    throw new AppError(409, "conflict", FINISHED);
  }
}

export async function listReports(
  tx: TenantTx,
  context: TenantContext,
  orderId: string,
  input: { limit: number; cursor?: string },
): Promise<{ items: ReportRecord[]; next_cursor: string | null }> {
  await requireManufacturingActive(tx, context);
  const order = await loadVisibleOrder(tx, context, orderId);
  const rows = await tx.execute<ReportRow>(sql`
    select ${REPORT_COLUMNS}
    from manufacturing_reports r
    where r.tenant_id = ${context.tenantId}::uuid
      and r.order_id = ${orderId}::uuid
      and (${input.cursor || null}::uuid is null or r.id < ${input.cursor || null}::uuid)
    order by r.id desc
    limit ${input.limit + 1}
  `);
  const page = pageOf([...rows], input.limit);
  return {
    items: await mapReports(tx, context, order, page.items),
    next_cursor: page.next_cursor,
  };
}

export async function getReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<ReportRecord> {
  await requireManufacturingActive(tx, context);
  const { order_id: orderId } = await findReport(tx, context, id);
  const order = await loadVisibleOrder(tx, context, orderId, { missing: MISSING });
  return reportRecord(tx, context, order, id);
}

/** Un borrador puede quedar sin tipo o sin cantidad; confirmar los exige (regla 13). */
async function prepareReport(
  tx: TenantTx,
  context: TenantContext,
  order: OrderRow,
  input: ReportInput,
) {
  const reportType = optionalText(input.reportType);
  if (reportType !== null && reportType !== "parcial" && reportType !== "final") {
    throw new AppError(400, "bad_request", "El tipo de reporte debe ser parcial o final.");
  }
  const produced =
    input.producedQuantity === null || input.producedQuantity === undefined
      ? null
      : MoneyService.acceptCaptured(input.producedQuantity);
  return {
    reportType,
    produced,
    notes: optionalText(input.notes),
    lines: await prepareLines(tx, context, order.product_id, input.lines),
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
  const report = await prepareReport(tx, context, order, input);
  const id = uuidv7();
  await tx.execute(sql`
    insert into manufacturing_reports (
      id, tenant_id, branch_id, order_id, report_type, produced_quantity, produced_quantity_scale,
      notes, status, created_by, created_at, updated_by, updated_at
    ) values (
      ${id}::uuid, ${context.tenantId}::uuid, ${order.branch_id}::uuid, ${order.id}::uuid,
      ${report.reportType}, ${report.produced?.amount ?? null}::numeric,
      ${report.produced?.writtenScale ?? null}::smallint, ${report.notes}, 'borrador',
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  await replaceLines(tx, context, "report", id, report.lines);
  await AuditService.record(tx, context, {
    action: "manufacturing_report.created",
    entity: "manufacturing_report",
    entityId: id,
    metadata: {
      orderId: order.id,
      status: "borrador",
      reportType: report.reportType,
      lines: report.lines.length,
    },
  });
  return reportRecord(tx, context, order, id);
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
  const report = await prepareReport(tx, context, order, input);
  await tx.execute(sql`
    update manufacturing_reports
    set report_type = ${report.reportType},
        produced_quantity = ${report.produced?.amount ?? null}::numeric,
        produced_quantity_scale = ${report.produced?.writtenScale ?? null}::smallint,
        notes = ${report.notes},
        updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await replaceLines(tx, context, "report", id, report.lines);
  await AuditService.record(tx, context, {
    action: "manufacturing_report.updated",
    entity: "manufacturing_report",
    entityId: id,
    metadata: {
      orderId: order.id,
      status: "borrador",
      reportType: report.reportType,
      lines: report.lines.length,
    },
  });
  return reportRecord(tx, context, order, id);
}

export async function confirmReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<ReportRecord> {
  const { order, report } = await lockReport(tx, context, id);
  requireDraft(report, "confirmar");
  requireOpenOrder(order);
  const lines = await freezeLines(tx, context, "report", report.id, order.product_id);
  const blocker = confirmBlocker(report, lines.length);
  if (blocker) {
    throw blocker;
  }
  // Los totales de la orden deben caber en la precisión permitida (000A §5.1 punto 1).
  const production = (await readProduction(tx, context, [order.id])).get(order.id);
  MoneyService.add(production?.produced ?? ZERO, producedOf(report) ?? ZERO);
  const used = (await readUsedInputs(tx, context, [order.id])).get(order.id);
  for (const line of lines) {
    MoneyService.add(used?.get(line.productId)?.quantity ?? ZERO, line.quantity);
  }
  // La serie se bloquea al final (000A §5 punto 5).
  const { folio } = await FolioService.issue(tx, context, {
    documentType: MANUFACTURING_DOCUMENT_TYPES.report,
  });
  try {
    // Con la orden bloqueada, la hora de cada confirmación es posterior a la del reporte anterior.
    await tx.execute(sql`
      update manufacturing_reports
      set status = 'confirmado', folio = ${folio}, confirmed_at = clock_timestamp(),
          updated_by = ${context.userId}::uuid, updated_at = now()
      where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
    `);
  } catch (error) {
    if (isUniqueViolation(error, "manufacturing_reports_final_uidx")) {
      throw new AppError(409, "conflict", FINISHED);
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "manufacturing_report.confirmed",
    entity: "manufacturing_report",
    entityId: id,
    metadata: {
      previousStatus: "borrador",
      status: "confirmado",
      folio,
      orderId: order.id,
      reportType: report.report_type,
      lines: lines.length,
    },
  });
  return reportRecord(tx, context, order, id);
}

/** También procede si la orden ya se anuló (regla 16). */
export async function discardReport(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<ReportRecord> {
  const { order, report } = await lockReport(tx, context, id);
  requireDraft(report, "descartar");
  await tx.execute(sql`
    update manufacturing_reports
    set status = 'descartado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "manufacturing_report.discarded",
    entity: "manufacturing_report",
    entityId: id,
    metadata: { previousStatus: "borrador", status: "descartado", orderId: order.id },
  });
  return reportRecord(tx, context, order, id);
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
  if (order.finished && report.report_type !== "final") {
    throw new AppError(409, "conflict", FINISHED);
  }
  await tx.execute(sql`select set_config('app.void_reason', ${motive}, true)`);
  await tx.execute(sql`
    update manufacturing_reports
    set status = 'anulado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "manufacturing_report.voided",
    entity: "manufacturing_report",
    entityId: id,
    reason: motive,
    metadata: {
      previousStatus: "confirmado",
      status: "anulado",
      folio: report.folio,
      orderId: order.id,
      reportType: report.report_type,
    },
  });
  return reportRecord(tx, context, order, id);
}
