import { sql } from "drizzle-orm";
import { AuditService } from "../audit/record.ts";
import type { TenantContext, TenantTx } from "../db/tx.ts";
import { AppError } from "../http/errors.ts";
import { uuidv7 } from "../ids.ts";
import { fileSha256 } from "./hash.ts";
import { IMPORT_MAX_COMPRESSED_BYTES } from "./limits.ts";
import { ImportRejectedError } from "./reject.ts";
import { runImportWorker } from "./run-worker.ts";
import {
  deleteImportObject,
  downloadImportObject,
  importObjectKey,
  putImportObject,
} from "./storage.ts";
import type { ImportModuleKey, ImportReport, ImportRowError, ParsedSheet } from "./types.ts";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const OLE_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0]);

export type ImportAdapter<Row> = {
  moduleKey: ImportModuleKey;
  permission: string;
  readPermission: string;
  validateSheet: (sheet: ParsedSheet) => { rows: Row[]; errors: ImportRowError[] };
  validateDb: (tx: TenantTx, context: TenantContext, rows: Row[]) => Promise<ImportRowError[]>;
  insertRows: (tx: TenantTx, context: TenantContext, rows: Row[]) => Promise<number>;
};

export type PreparedImport<Row> = {
  fileName: string;
  sha256: string;
  bytes: Buffer;
  rows: Row[];
  rowCount: number;
};

function looksLikeXls(fileName: string, bytes: Buffer): boolean {
  return fileName.toLowerCase().endsWith(".xls") || bytes.subarray(0, 4).equals(OLE_MAGIC);
}

function looksLikeXlsx(fileName: string, bytes: Buffer): boolean {
  return fileName.toLowerCase().endsWith(".xlsx") && bytes.subarray(0, 2).toString("utf8") === "PK";
}

export function assertImportFile(fileName: string, bytes: Buffer): void {
  if (looksLikeXls(fileName, bytes)) {
    throw new AppError(400, "bad_request", "El formato .xls se rechaza. Guárdalo como .xlsx.");
  }
  if (!looksLikeXlsx(fileName, bytes)) {
    throw new AppError(400, "bad_request", "Solo se acepta un archivo .xlsx.");
  }
  if (bytes.length > IMPORT_MAX_COMPRESSED_BYTES) {
    throw new AppError(400, "bad_request", "El archivo supera el tamaño máximo permitido.");
  }
}

export async function prepareImport<Row>(
  adapter: ImportAdapter<Row>,
  fileName: string,
  bytes: Buffer,
): Promise<PreparedImport<Row>> {
  assertImportFile(fileName, bytes);
  const sha256 = fileSha256(bytes);
  const worker = await runImportWorker(bytes);
  if (!worker.ok) {
    throw new ImportRejectedError({
      fileName,
      sha256,
      rowCount: worker.rowCount,
      errors: worker.errors,
    });
  }
  const validated = adapter.validateSheet(worker.dataSheet);
  const rowCount = worker.dataSheet.rows.slice(1).filter((row) => row.some((cell) => cell)).length;
  if (validated.errors.length > 0) {
    throw new ImportRejectedError({
      fileName,
      sha256,
      rowCount,
      errors: validated.errors,
    });
  }
  return { fileName, sha256, bytes, rows: validated.rows, rowCount: validated.rows.length };
}

export async function executeImport<Row>(
  tx: TenantTx,
  context: TenantContext,
  adapter: ImportAdapter<Row>,
  prepared: PreparedImport<Row>,
): Promise<{
  importId: string;
  fileName: string;
  sha256: string;
  rowCount: number;
}> {
  const dbErrors = await adapter.validateDb(tx, context, prepared.rows);
  if (dbErrors.length > 0) {
    throw new ImportRejectedError({
      fileName: prepared.fileName,
      sha256: prepared.sha256,
      rowCount: prepared.rowCount,
      errors: dbErrors,
    });
  }

  const importId = uuidv7();
  const objectKey = importObjectKey(context.tenantId, importId);
  await putImportObject(objectKey, prepared.bytes, XLSX_TYPE);
  try {
    const inserted = await adapter.insertRows(tx, context, prepared.rows);
    await tx.execute(sql`
      insert into import_files (
        id, tenant_id, module_key, file_name, object_key, sha256, status, row_count,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${importId}::uuid,
        ${context.tenantId}::uuid,
        ${adapter.moduleKey},
        ${prepared.fileName},
        ${objectKey},
        ${prepared.sha256},
        'completed',
        ${inserted},
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
    await AuditService.record(tx, context, {
      action: "import.completed",
      entity: "import_file",
      entityId: importId,
      metadata: {
        fileName: prepared.fileName,
        sha256: prepared.sha256,
        moduleKey: adapter.moduleKey,
        rowCount: inserted,
      },
    });
    return {
      importId,
      fileName: prepared.fileName,
      sha256: prepared.sha256,
      rowCount: inserted,
    };
  } catch (error) {
    await deleteImportObject(objectKey);
    throw error;
  }
}

export async function recordFailedImport(
  tx: TenantTx,
  context: TenantContext,
  report: ImportReport,
  moduleKey: ImportModuleKey,
): Promise<void> {
  await AuditService.record(tx, context, {
    action: "import.rejected",
    entity: "import_file",
    reason: "El archivo se rechazó completo.",
    metadata: {
      fileName: report.fileName,
      sha256: report.sha256,
      moduleKey,
      rowCount: report.rowCount,
      errors: report.errors,
    },
  });
}

export async function loadImportFile(
  tx: TenantTx,
  context: TenantContext,
  importId: string,
): Promise<{
  id: string;
  moduleKey: ImportModuleKey;
  fileName: string;
  objectKey: string;
  status: string;
}> {
  const rows = await tx.execute<{
    id: string;
    module_key: ImportModuleKey;
    file_name: string;
    object_key: string;
    status: string;
  }>(sql`
    select id, module_key, file_name, object_key, status
    from import_files
    where tenant_id = ${context.tenantId}::uuid and id = ${importId}::uuid
  `);
  const row = rows[0];
  if (!row || row.status !== "completed") {
    throw new AppError(404, "not_found", "El archivo no existe.");
  }
  return {
    id: row.id,
    moduleKey: row.module_key,
    fileName: row.file_name,
    objectKey: row.object_key,
    status: row.status,
  };
}

export async function downloadStoredImport(objectKey: string): Promise<Buffer> {
  return downloadImportObject(objectKey);
}

export async function auditImportDownload(
  tx: TenantTx,
  context: TenantContext,
  importId: string,
  fileName: string,
): Promise<void> {
  await AuditService.record(tx, context, {
    action: "import.downloaded",
    entity: "import_file",
    entityId: importId,
    metadata: { fileName },
  });
}
