import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import type { MoneyValue } from "@/core/money/service";
import { CatalogService, type CatalogItemRef } from "@/modules/catalog/public";
import { PartnersService } from "@/modules/partners/public";
import { acceptQuantity, quantityFromDb } from "../values";

export type LineInput = { itemId: string; quantity: string };

export type LineRecord = {
  id: string;
  itemId: string;
  sku: string | null;
  itemName: string | null;
  unitCode: string | null;
  quantity: string;
};

type PreparedLine = { itemId: string; quantity: MoneyValue };

/** Partidas previstas de la orden y partidas usadas del reporte: misma forma, distinta tabla. */
export type LineOwner = "order" | "report";

const LINES = {
  order: { table: sql.raw("service_order_lines"), owner: sql.raw("order_id") },
  report: { table: sql.raw("service_report_lines"), owner: sql.raw("report_id") },
} as const;

/** Producto o servicio confirmado, con cantidad mayor que cero (regla 5). */
export async function prepareLines(
  tx: TenantTx,
  context: TenantContext,
  lines: LineInput[],
): Promise<PreparedLine[]> {
  const prepared: PreparedLine[] = [];
  for (const line of lines) {
    const item = await CatalogService.getActiveItem(tx, context, line.itemId);
    prepared.push({ itemId: item.id, quantity: acceptQuantity(line.quantity) });
  }
  return prepared;
}

/** Guarda las partidas del borrador. El rol de aplicación no borra: las anteriores quedan retiradas. */
export async function replaceLines(
  tx: TenantTx,
  context: TenantContext,
  kind: LineOwner,
  ownerId: string,
  lines: PreparedLine[],
): Promise<void> {
  const { table, owner } = LINES[kind];
  await tx.execute(sql`
    update ${table}
    set removed_at = now(), updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid
      and ${owner} = ${ownerId}::uuid
      and removed_at is null
  `);
  for (const line of lines) {
    // uuidv7() de PostgreSQL conserva el orden de captura dentro del mismo milisegundo.
    await tx.execute(sql`
      insert into ${table} (
        id, tenant_id, ${owner}, item_id, quantity, quantity_scale,
        created_by, created_at, updated_by, updated_at
      ) values (
        uuidv7(), ${context.tenantId}::uuid, ${ownerId}::uuid, ${line.itemId}::uuid,
        ${line.quantity.amount}::numeric, ${line.quantity.writtenScale},
        ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
      )
    `);
  }
}

/** Partidas vigentes. En un borrador el nombre sale de Catálogo; en un confirmado, de la copia. */
export async function readLines(
  tx: TenantTx,
  context: TenantContext,
  kind: LineOwner,
  ownerId: string,
): Promise<LineRecord[]> {
  const { table, owner } = LINES[kind];
  const rows = await tx.execute<{
    id: string;
    item_id: string;
    sku: string | null;
    item_name: string | null;
    unit_code: string | null;
    quantity: string;
    quantity_scale: number;
  }>(sql`
    select id, item_id, sku, item_name, unit_code, quantity, quantity_scale
    from ${table}
    where tenant_id = ${context.tenantId}::uuid
      and ${owner} = ${ownerId}::uuid
      and removed_at is null
    order by id
  `);
  const live = new Map<string, CatalogItemRef | null>();
  const records: LineRecord[] = [];
  for (const row of rows) {
    if (row.sku === null && !live.has(row.item_id)) {
      live.set(row.item_id, await findItem(tx, context, row.item_id));
    }
    const item = live.get(row.item_id);
    records.push({
      id: row.id,
      itemId: row.item_id,
      sku: row.sku ?? item?.sku ?? null,
      itemName: row.item_name ?? item?.name ?? null,
      unitCode: row.unit_code ?? item?.unitCode ?? null,
      quantity: quantityFromDb(row.quantity, row.quantity_scale).amount,
    });
  }
  return records;
}

/** Al confirmar: comprueba cada artículo y copia sus datos a la partida. */
export async function freezeLines(
  tx: TenantTx,
  context: TenantContext,
  kind: LineOwner,
  ownerId: string,
): Promise<void> {
  const { table, owner } = LINES[kind];
  const rows = await tx.execute<{ item_id: string }>(sql`
    select distinct item_id from ${table}
    where tenant_id = ${context.tenantId}::uuid
      and ${owner} = ${ownerId}::uuid
      and removed_at is null
    order by item_id
  `);
  for (const row of rows) {
    const item = await CatalogService.getActiveItem(tx, context, row.item_id);
    const itemType = kind === "report" ? sql`item_type = ${item.itemType},` : sql``;
    await tx.execute(sql`
      update ${table}
      set ${itemType}
          sku = ${item.sku}, item_name = ${item.name}, unit_code = ${item.unitCode},
          updated_by = ${context.userId}::uuid, updated_at = now()
      where tenant_id = ${context.tenantId}::uuid
        and ${owner} = ${ownerId}::uuid
        and item_id = ${row.item_id}::uuid
        and removed_at is null
    `);
  }
}

/** Artículo para mostrar. Uno que ya no está disponible queda sin datos. */
export async function findItem(
  tx: TenantTx,
  context: TenantContext,
  itemId: string,
): Promise<CatalogItemRef | null> {
  try {
    return await CatalogService.getActiveItem(tx, context, itemId);
  } catch (error) {
    if (error instanceof AppError) {
      return null;
    }
    throw error;
  }
}

/** Nombre del tercero para un borrador, que todavía no guarda copia. */
export async function findPartyName(
  tx: TenantTx,
  context: TenantContext,
  partyId: string,
): Promise<string | null> {
  try {
    return (await PartnersService.getActiveParty(tx, context, partyId)).displayName;
  } catch (error) {
    if (error instanceof AppError) {
      return null;
    }
    throw error;
  }
}
