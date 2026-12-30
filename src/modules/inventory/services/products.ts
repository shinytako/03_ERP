import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { CatalogService, type CatalogItemRef } from "@/modules/catalog/public";

/** Producto confirmado e inventariable, consultado por el servicio público de Catálogo. */
export async function requireProduct(
  tx: TenantTx,
  context: TenantContext,
  productId: string,
): Promise<CatalogItemRef> {
  const item = await CatalogService.getActiveItem(tx, context, productId);
  if (!item.inventoriable) {
    throw new AppError(409, "conflict", `Un servicio no mueve existencia: ${item.sku}.`);
  }
  return item;
}

export type ProductLabel = { sku: string | null; name: string | null };

/** SKU y nombre para mostrar. Un artículo que ya no está disponible queda sin etiqueta. */
export async function productLabels(
  tx: TenantTx,
  context: TenantContext,
  productIds: string[],
): Promise<Map<string, ProductLabel>> {
  const labels = new Map<string, ProductLabel>();
  for (const productId of new Set(productIds)) {
    try {
      const item = await CatalogService.getActiveItem(tx, context, productId);
      labels.set(productId, { sku: item.sku, name: item.name });
    } catch (error) {
      if (!(error instanceof AppError)) {
        throw error;
      }
      labels.set(productId, { sku: null, name: null });
    }
  }
  return labels;
}
