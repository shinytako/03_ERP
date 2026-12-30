import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { ModuleRegistryService } from "@/core/modules/registry";
import type { MoneyValue } from "@/core/money/service";
import { CatalogService, type CatalogItemRef } from "@/modules/catalog/public";
import { acceptQuantity, quantityFromDb } from "../values";
import { uuidList } from "./access";

export type LineInput = { productId: string; quantity: string };

export type LineRecord = {
  id: string;
  productId: string;
  sku: string | null;
  productName: string | null;
  unitCode: string | null;
  quantity: string;
};

export type PreparedLine = { productId: string; quantity: MoneyValue };

/** Insumos previstos de una orden o insumos usados de un reporte. */
export type LineOwner = "order" | "report";

const TABLES = {
  order: { table: sql.raw("manufacturing_order_lines"), parent: sql.raw("order_id") },
  report: { table: sql.raw("manufacturing_report_lines"), parent: sql.raw("report_id") },
} as const;

type LineRow = {
  id: string;
  parent_id: string;
  product_id: string;
  sku: string | null;
  product_name: string | null;
  unit_code: string | null;
  quantity: string;
  quantity_scale: number;
};

/** Solo productos confirmados de la empresa (regla 3). */
export async function requireProduct(
  tx: TenantTx,
  context: TenantContext,
  productId: string,
): Promise<CatalogItemRef> {
  if (!(await ModuleRegistryService.isActive(tx, context, "catalog"))) {
    throw new AppError(403, "forbidden", "Catálogo no está activo. Se necesita para comprobar los productos.");
  }
  const item = await CatalogService.getActiveItem(tx, context, productId);
  if (item.itemType !== "producto") {
    throw new AppError(
      400,
      "bad_request",
      `${item.sku} es un servicio. Fabricaciones solo admite productos.`,
    );
  }
  return item;
}

/** Producto para mostrar. Uno que ya no está disponible queda sin datos. */
export async function findProduct(
  tx: TenantTx,
  context: TenantContext,
  productId: string,
): Promise<CatalogItemRef | null> {
  try {
    return await CatalogService.getActiveItem(tx, context, productId);
  } catch (error) {
    if (error instanceof AppError) {
      return null;
    }
    throw error;
  }
}

function requireOtherProduct(product: CatalogItemRef, orderProductId: string): void {
  if (product.id === orderProductId) {
    throw new AppError(
      400,
      "bad_request",
      `${product.sku} es el producto que fabrica la orden y no puede ser su insumo.`,
    );
  }
}

/** Cada insumo es un producto, una sola vez, con cantidad mayor que cero y distinto del fabricado (reglas 3, 5 y 6). */
export async function prepareLines(
  tx: TenantTx,
  context: TenantContext,
  orderProductId: string,
  lines: LineInput[],
): Promise<PreparedLine[]> {
  const prepared: PreparedLine[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const quantity = acceptQuantity(line.quantity);
    const product = await requireProduct(tx, context, line.productId);
    requireOtherProduct(product, orderProductId);
    if (seen.has(product.id)) {
      throw new AppError(
        400,
        "bad_request",
        `El insumo ${product.sku} está repetido. Captúralo una sola vez con su cantidad total.`,
      );
    }
    seen.add(product.id);
    prepared.push({ productId: product.id, quantity });
  }
  return prepared;
}

/** Guarda los insumos del borrador, con su documento ya bloqueado. Los anteriores quedan retirados. */
export async function replaceLines(
  tx: TenantTx,
  context: TenantContext,
  owner: LineOwner,
  parentId: string,
  lines: PreparedLine[],
): Promise<void> {
  const { table, parent } = TABLES[owner];
  await tx.execute(sql`
    update ${table}
    set removed_at = now(), updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid
      and ${parent} = ${parentId}::uuid
      and removed_at is null
  `);
  for (const line of lines) {
    // uuidv7() de PostgreSQL conserva el orden de captura dentro del mismo milisegundo.
    await tx.execute(sql`
      insert into ${table} (
        id, tenant_id, ${parent}, product_id, quantity, quantity_scale,
        created_by, created_at, updated_by, updated_at
      ) values (
        uuidv7(), ${context.tenantId}::uuid, ${parentId}::uuid, ${line.productId}::uuid,
        ${line.quantity.amount}::numeric, ${line.quantity.writtenScale},
        ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
      )
    `);
  }
}

async function lineRows(
  tx: TenantTx,
  context: TenantContext,
  owner: LineOwner,
  parentIds: string[],
): Promise<LineRow[]> {
  const { table, parent } = TABLES[owner];
  const rows = await tx.execute<LineRow>(sql`
    select id, ${parent} as parent_id, product_id, sku, product_name, unit_code,
           quantity, quantity_scale
    from ${table}
    where tenant_id = ${context.tenantId}::uuid
      and ${parent} in (${uuidList(parentIds)})
      and removed_at is null
    order by id
  `);
  return [...rows];
}

/** Insumos vigentes por documento. En un borrador el nombre sale de Catálogo; en un confirmado, de la copia. */
export async function readLines(
  tx: TenantTx,
  context: TenantContext,
  owner: LineOwner,
  parentIds: string[],
): Promise<Map<string, LineRecord[]>> {
  const live = new Map<string, CatalogItemRef | null>();
  const byParent = new Map<string, LineRecord[]>();
  for (const row of await lineRows(tx, context, owner, parentIds)) {
    if (row.sku === null && !live.has(row.product_id)) {
      live.set(row.product_id, await findProduct(tx, context, row.product_id));
    }
    const product = live.get(row.product_id);
    const records = byParent.get(row.parent_id) ?? [];
    byParent.set(row.parent_id, records);
    records.push({
      id: row.id,
      productId: row.product_id,
      sku: row.sku ?? product?.sku ?? null,
      productName: row.product_name ?? product?.name ?? null,
      unitCode: row.unit_code ?? product?.unitCode ?? null,
      quantity: quantityFromDb(row.quantity, row.quantity_scale).amount,
    });
  }
  return byParent;
}

/** Al confirmar: comprueba cada insumo y copia sus datos. Devuelve los insumos comprobados. */
export async function freezeLines(
  tx: TenantTx,
  context: TenantContext,
  owner: LineOwner,
  parentId: string,
  orderProductId: string,
): Promise<PreparedLine[]> {
  const { table } = TABLES[owner];
  const frozen: PreparedLine[] = [];
  for (const row of await lineRows(tx, context, owner, [parentId])) {
    const product = await requireProduct(tx, context, row.product_id);
    requireOtherProduct(product, orderProductId);
    await tx.execute(sql`
      update ${table}
      set sku = ${product.sku}, product_name = ${product.name}, unit_code = ${product.unitCode},
          updated_by = ${context.userId}::uuid, updated_at = now()
      where tenant_id = ${context.tenantId}::uuid and id = ${row.id}::uuid
    `);
    frozen.push({
      productId: product.id,
      quantity: quantityFromDb(row.quantity, row.quantity_scale),
    });
  }
  return frozen;
}
