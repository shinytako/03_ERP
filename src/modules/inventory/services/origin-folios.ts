import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { FieldServiceService } from "@/modules/field-service/public";
import { ManufacturingService } from "@/modules/manufacturing/public";
import { RepairsService } from "@/modules/repairs/public";
import { requireInventoryActive } from "./access";

const ORIGIN_FOLIO_LISTERS = {
  field_service: FieldServiceService.listOrderFolios,
  repair: RepairsService.listOrderFolios,
  manufacturing: ManufacturingService.listOrderFolios,
} as const;

export type OriginFolioItem = { id: string; folio: string };

/** Folios del módulo de origen, para capturar un movimiento sin teclear el folio. */
export async function listOriginFolios(
  tx: TenantTx,
  context: TenantContext,
  input: { originType: string; limit: number; cursor?: string },
): Promise<{ items: OriginFolioItem[]; next_cursor: string | null }> {
  await requireInventoryActive(tx, context);
  const list = ORIGIN_FOLIO_LISTERS[input.originType as keyof typeof ORIGIN_FOLIO_LISTERS];
  if (!list) {
    throw new AppError(400, "bad_request", "El tipo de origen no es válido.");
  }
  return list(tx, context, { limit: input.limit, cursor: input.cursor });
}
