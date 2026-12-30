import { sql } from "drizzle-orm";
import { AuditService } from "../audit/record.ts";
import type { TenantContext, TenantTx } from "../db/tx.ts";
import { AppError } from "../http/errors.ts";
import { uuidv7 } from "../ids.ts";

export type FolioSeriesRecord = {
  id: string;
  branchId: string;
  documentType: string;
  prefix: string;
  padLength: number;
  nextNumber: string;
  status: string;
};

type SeriesRow = {
  id: string;
  branch_id: string;
  document_type: string;
  prefix: string;
  pad_length: number;
  next_number: string;
  status: string;
};

function isActiveSeriesConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as {
    code?: string;
    constraint_name?: string;
    message?: string;
    cause?: { code?: string; constraint_name?: string; message?: string };
  };
  const code = candidate.code ?? candidate.cause?.code;
  const constraint = candidate.constraint_name ?? candidate.cause?.constraint_name ?? "";
  const message = `${candidate.message ?? ""} ${candidate.cause?.message ?? ""}`;
  return code === "23505" || constraint.includes("folio_series_active_uidx") || message.includes("folio_series_active_uidx");
}

function mapSeries(row: SeriesRow): FolioSeriesRecord {
  return {
    id: row.id,
    branchId: row.branch_id,
    documentType: row.document_type,
    prefix: row.prefix,
    padLength: row.pad_length,
    nextNumber: String(row.next_number),
    status: row.status,
  };
}

async function requireAssignedBranch(
  tx: TenantTx,
  context: TenantContext,
  branchId: string,
): Promise<void> {
  const rows = await tx.execute<{ id: string }>(sql`
    select b.id
    from branches b
    join user_branches ub on ub.branch_id = b.id
    where b.id = ${branchId}::uuid
      and b.tenant_id = ${context.tenantId}::uuid
      and ub.user_id = ${context.userId}::uuid
      and b.status = 'activa'
  `);
  if (!rows[0]) {
    throw new AppError(403, "forbidden", "No tienes permiso.");
  }
}

export async function listFolioSeries(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: FolioSeriesRecord[]; next_cursor: string | null }> {
  const limit = input.limit;
  const rows = input.cursor
    ? await tx.execute<SeriesRow>(sql`
        select s.id, s.branch_id, s.document_type, s.prefix, s.pad_length,
               s.next_number::text as next_number, s.status
        from folio_series s
        join user_branches ub on ub.branch_id = s.branch_id
        where s.tenant_id = ${context.tenantId}::uuid
          and ub.user_id = ${context.userId}::uuid
          and s.id > ${input.cursor}::uuid
        order by s.id
        limit ${limit + 1}
      `)
    : await tx.execute<SeriesRow>(sql`
        select s.id, s.branch_id, s.document_type, s.prefix, s.pad_length,
               s.next_number::text as next_number, s.status
        from folio_series s
        join user_branches ub on ub.branch_id = s.branch_id
        where s.tenant_id = ${context.tenantId}::uuid
          and ub.user_id = ${context.userId}::uuid
        order by s.id
        limit ${limit + 1}
      `);

  const extra = rows.length > limit;
  const items = rows.slice(0, limit).map(mapSeries);
  return {
    items,
    next_cursor: extra ? (items[items.length - 1]?.id ?? null) : null,
  };
}

export async function getFolioSeries(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<FolioSeriesRecord> {
  const rows = await tx.execute<SeriesRow>(sql`
    select s.id, s.branch_id, s.document_type, s.prefix, s.pad_length,
           s.next_number::text as next_number, s.status
    from folio_series s
    join user_branches ub on ub.branch_id = s.branch_id
    where s.id = ${id}::uuid
      and s.tenant_id = ${context.tenantId}::uuid
      and ub.user_id = ${context.userId}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "La serie de folios no existe.");
  }
  return mapSeries(row);
}

export async function createFolioSeries(
  tx: TenantTx,
  context: TenantContext,
  input: {
    branchId: string;
    documentType: string;
    prefix: string;
    padLength: number;
  },
): Promise<FolioSeriesRecord> {
  await requireAssignedBranch(tx, context, input.branchId);
  const prefix = input.prefix.trim().toUpperCase();
  const documentType = input.documentType.trim();
  if (!/^[A-Z0-9]+$/.test(prefix)) {
    throw new AppError(400, "bad_request", "El prefijo no es válido.");
  }
  if (!/^[a-z][a-z0-9_]*$/.test(documentType)) {
    throw new AppError(400, "bad_request", "El tipo de documento no es válido.");
  }
  if (!Number.isInteger(input.padLength) || input.padLength < 1 || input.padLength > 12) {
    throw new AppError(400, "bad_request", "La longitud del consecutivo no es válida.");
  }

  const id = uuidv7();
  try {
    await tx.execute(sql`
      insert into folio_series (
        id, tenant_id, branch_id, document_type, prefix, pad_length, next_number,
        status, created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${input.branchId}::uuid,
        ${documentType},
        ${prefix},
        ${input.padLength},
        1,
        'activa',
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
  } catch (error) {
    if (isActiveSeriesConflict(error)) {
      throw new AppError(
        409,
        "conflict",
        "Ya existe una serie activa para ese tipo de documento en la sucursal.",
      );
    }
    throw error;
  }

  await AuditService.record(tx, context, {
    action: "folio_series.created",
    entity: "folio_series",
    entityId: id,
    branchId: input.branchId,
    metadata: { documentType, prefix, padLength: input.padLength },
  });

  return getFolioSeries(tx, context, id);
}

export async function updateFolioSeries(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: { prefix?: string; padLength?: number; status?: string },
): Promise<FolioSeriesRecord> {
  const current = await getFolioSeries(tx, context, id);
  const prefix = input.prefix !== undefined ? input.prefix.trim().toUpperCase() : current.prefix;
  const padLength = input.padLength ?? current.padLength;
  const status = input.status ?? current.status;

  if (!/^[A-Z0-9]+$/.test(prefix)) {
    throw new AppError(400, "bad_request", "El prefijo no es válido.");
  }
  if (!Number.isInteger(padLength) || padLength < 1 || padLength > 12) {
    throw new AppError(400, "bad_request", "La longitud del consecutivo no es válida.");
  }
  if (status !== "activa" && status !== "inactiva") {
    throw new AppError(400, "bad_request", "El estado de la serie no es válido.");
  }

  try {
    await tx.execute(sql`
      update folio_series
      set prefix = ${prefix},
          pad_length = ${padLength},
          status = ${status},
          updated_by = ${context.userId}::uuid,
          updated_at = now()
      where id = ${id}::uuid
        and tenant_id = ${context.tenantId}::uuid
    `);
  } catch (error) {
    if (isActiveSeriesConflict(error)) {
      throw new AppError(
        409,
        "conflict",
        "Ya existe una serie activa para ese tipo de documento en la sucursal.",
      );
    }
    throw error;
  }

  await AuditService.record(tx, context, {
    action: "folio_series.updated",
    entity: "folio_series",
    entityId: id,
    branchId: current.branchId,
    metadata: { prefix, padLength, status },
  });

  return getFolioSeries(tx, context, id);
}
