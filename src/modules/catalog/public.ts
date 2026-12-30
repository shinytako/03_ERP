import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { ModuleRegistryService } from "@/core/modules/registry";
import { CATALOG_MODULE_KEY } from "./manifest";

export type CatalogItemRef = {
  id: string;
  sku: string;
  name: string;
  itemType: string;
  inventoriable: boolean;
  lotTracked: boolean;
  unitId: string;
  unitCode: string;
  classificationId: string;
  manufacturable: boolean;
};

export async function getActiveItem(
  tx: TenantTx,
  context: TenantContext,
  itemId: string,
): Promise<CatalogItemRef> {
  if (!(await ModuleRegistryService.isActive(tx, context, CATALOG_MODULE_KEY))) {
    throw new AppError(403, "forbidden", "Ese módulo no está activo.");
  }
  const rows = await tx.execute<{
    id: string;
    sku: string;
    name: string;
    item_type: string;
    lot_tracked: boolean;
    unit_id: string;
    unit_code: string;
    classification_id: string;
    manufacturable: boolean;
    status: string;
    tenant_id: string;
  }>(sql`
    select i.id, i.tenant_id, i.sku, i.name, i.item_type, i.lot_tracked, i.unit_id, u.code as unit_code,
           i.classification_id, c.manufacturable, i.status
    from catalog_items i
    join catalog_units u on u.id = i.unit_id
    join catalog_classifications c on c.id = i.classification_id
    where i.id = ${itemId}::uuid
  `);
  const row = rows[0];
  if (!row || row.tenant_id !== context.tenantId || row.status !== "confirmado") {
    throw new AppError(404, "not_found", "El artículo no está disponible.");
  }
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    itemType: row.item_type,
    inventoriable: row.item_type === "producto",
    lotTracked: row.lot_tracked,
    unitId: row.unit_id,
    unitCode: row.unit_code,
    classificationId: row.classification_id,
    manufacturable: row.manufacturable,
  };
}

export const CatalogService = { getActiveItem };
