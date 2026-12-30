import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "../db/tx.ts";
import { AppError } from "../http/errors.ts";
import { formatFolio } from "./format.ts";

export async function issue(
  tx: TenantTx,
  context: TenantContext,
  input: { documentType: string },
): Promise<{ folio: string }> {
  if (!context.branchId) {
    throw new AppError(400, "bad_request", "Falta la sucursal.");
  }

  const locked = await tx.execute<{
    id: string;
    prefix: string;
    pad_length: number;
    next_number: string;
    status: string;
  }>(sql`
    select id, prefix, pad_length, next_number::text as next_number, status
    from folio_series
    where tenant_id = ${context.tenantId}::uuid
      and branch_id = ${context.branchId}::uuid
      and document_type = ${input.documentType}
      and status = 'activa'
    for update
  `);

  const series = locked[0];
  if (!series) {
    throw new AppError(409, "conflict", "No hay una serie activa para este documento.");
  }

  const folio = formatFolio(series.prefix, series.next_number, series.pad_length);
  await tx.execute(sql`
    update folio_series
    set next_number = next_number + 1,
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where id = ${series.id}::uuid
  `);

  return { folio };
}

export const FolioService = { issue };
