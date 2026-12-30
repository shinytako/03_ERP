import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { isUniqueViolation } from "@/core/db/unique";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { uuidv7 } from "@/core/ids";
import { ModuleRegistryService } from "@/core/modules/registry";
import { InventoryService } from "@/modules/inventory/public";
import { CATALOG_MODULE_KEY } from "../manifest";
import { normalizeSku } from "../normalize";
import { requireActiveClassification } from "./classifications";
import { requireActiveUnit } from "./units";

export type CatalogItemRecord = {
  id: string;
  sku: string;
  name: string;
  itemType: string;
  unitId: string;
  unitCode: string;
  lotTracked: boolean;
  classificationId: string;
  classificationCode: string;
  classificationName: string;
  manufacturable: boolean;
  status: string;
};

type ItemRow = {
  id: string;
  sku: string;
  name: string;
  item_type: string;
  unit_id: string;
  unit_code: string;
  lot_tracked: boolean;
  classification_id: string;
  classification_code: string;
  classification_name: string;
  manufacturable: boolean;
  status: string;
};

function mapItem(row: ItemRow): CatalogItemRecord {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    itemType: row.item_type,
    unitId: row.unit_id,
    unitCode: row.unit_code,
    lotTracked: row.lot_tracked,
    classificationId: row.classification_id,
    classificationCode: row.classification_code,
    classificationName: row.classification_name,
    manufacturable: row.manufacturable,
    status: row.status,
  };
}

async function requireCatalogActive(tx: TenantTx, context: TenantContext): Promise<void> {
  if (!(await ModuleRegistryService.isActive(tx, context, CATALOG_MODULE_KEY))) {
    throw new AppError(403, "forbidden", "Ese módulo no está activo.");
  }
}

async function loadItem(tx: TenantTx, context: TenantContext, itemId: string): Promise<ItemRow> {
  const rows = await tx.execute<ItemRow>(sql`
    select i.id, i.sku, i.name, i.item_type, i.unit_id, u.code as unit_code, i.lot_tracked,
           i.classification_id, c.code as classification_code, c.name as classification_name,
           c.manufacturable, i.status
    from catalog_items i
    join catalog_units u on u.id = i.unit_id
    join catalog_classifications c on c.id = i.classification_id
    where i.tenant_id = ${context.tenantId}::uuid and i.id = ${itemId}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "El producto o servicio no existe.");
  }
  return row;
}

function requireName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new AppError(400, "bad_request", "El nombre es obligatorio.");
  }
  return trimmed;
}

function requireItemType(itemType: string): "producto" | "servicio" {
  if (itemType !== "producto" && itemType !== "servicio") {
    throw new AppError(400, "bad_request", "El tipo de artículo no es válido.");
  }
  return itemType;
}

function requireLot(itemType: "producto" | "servicio", lotTracked: boolean): boolean {
  if (itemType === "servicio" && lotTracked) {
    throw new AppError(400, "bad_request", "Un servicio no se controla por lote.");
  }
  return lotTracked;
}

function duplicateSkuError(): AppError {
  return new AppError(409, "conflict", "Ese SKU ya existe en esta empresa.");
}

export async function listItems(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: CatalogItemRecord[]; next_cursor: string | null }> {
  await requireCatalogActive(tx, context);
  const rows = input.cursor
    ? await tx.execute<ItemRow>(sql`
        select i.id, i.sku, i.name, i.item_type, i.unit_id, u.code as unit_code, i.lot_tracked,
               i.classification_id, c.code as classification_code, c.name as classification_name,
               c.manufacturable, i.status
        from catalog_items i
        join catalog_units u on u.id = i.unit_id
        join catalog_classifications c on c.id = i.classification_id
        where i.tenant_id = ${context.tenantId}::uuid and i.id > ${input.cursor}::uuid
        order by i.id
        limit ${input.limit + 1}
      `)
    : await tx.execute<ItemRow>(sql`
        select i.id, i.sku, i.name, i.item_type, i.unit_id, u.code as unit_code, i.lot_tracked,
               i.classification_id, c.code as classification_code, c.name as classification_name,
               c.manufacturable, i.status
        from catalog_items i
        join catalog_units u on u.id = i.unit_id
        join catalog_classifications c on c.id = i.classification_id
        where i.tenant_id = ${context.tenantId}::uuid
        order by i.id
        limit ${input.limit + 1}
      `);
  return pageOf(
    rows.map((row) => ({ ...mapItem(row), id: row.id })),
    input.limit,
  );
}

export async function getItem(
  tx: TenantTx,
  context: TenantContext,
  itemId: string,
): Promise<CatalogItemRecord> {
  await requireCatalogActive(tx, context);
  return mapItem(await loadItem(tx, context, itemId));
}

export async function createItem(
  tx: TenantTx,
  context: TenantContext,
  input: {
    sku: string;
    name: string;
    itemType: string;
    unitId: string;
    lotTracked: boolean;
    classificationId: string;
  },
): Promise<CatalogItemRecord> {
  await requireCatalogActive(tx, context);
  const sku = normalizeSku(input.sku);
  if (!sku) {
    throw new AppError(400, "bad_request", "El SKU es obligatorio.");
  }
  const name = requireName(input.name);
  const itemType = requireItemType(input.itemType);
  const lotTracked = requireLot(itemType, input.lotTracked);
  if (!input.unitId) {
    throw new AppError(400, "bad_request", "La unidad de medida es obligatoria.");
  }
  if (!input.classificationId) {
    throw new AppError(400, "bad_request", "La clasificación es obligatoria.");
  }
  await requireActiveUnit(tx, context, input.unitId);
  await requireActiveClassification(tx, context, input.classificationId);
  const id = uuidv7();
  try {
    await tx.execute(sql`
      insert into catalog_items (
        id, tenant_id, sku, name, item_type, unit_id, lot_tracked, classification_id, status,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${sku},
        ${name},
        ${itemType},
        ${input.unitId}::uuid,
        ${lotTracked},
        ${input.classificationId}::uuid,
        'borrador',
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
  } catch (error) {
    if (isUniqueViolation(error, "catalog_items_sku_uidx")) {
      throw duplicateSkuError();
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "catalog_item.created",
    entity: "catalog_item",
    entityId: id,
    metadata: { sku, itemType, lotTracked, classificationId: input.classificationId },
  });
  return getItem(tx, context, id);
}

export async function updateDraftItem(
  tx: TenantTx,
  context: TenantContext,
  itemId: string,
  input: {
    sku?: string;
    name?: string;
    itemType?: string;
    unitId?: string;
    lotTracked?: boolean;
    classificationId?: string;
  },
): Promise<CatalogItemRecord> {
  await requireCatalogActive(tx, context);
  const current = await loadItem(tx, context, itemId);
  if (current.status !== "borrador") {
    throw new AppError(409, "conflict", "Solo un borrador se puede editar.");
  }
  const sku = input.sku === undefined ? current.sku : normalizeSku(input.sku);
  if (!sku) {
    throw new AppError(400, "bad_request", "El SKU es obligatorio.");
  }
  const name = requireName(input.name ?? current.name);
  const itemType = requireItemType(input.itemType ?? current.item_type);
  const lotTracked = requireLot(
    itemType,
    input.lotTracked === undefined ? current.lot_tracked : input.lotTracked,
  );
  const unitId = input.unitId ?? current.unit_id;
  const classificationId = input.classificationId ?? current.classification_id;
  await requireActiveUnit(tx, context, unitId);
  await requireActiveClassification(tx, context, classificationId);
  try {
    await tx.execute(sql`
      update catalog_items
      set sku = ${sku},
          name = ${name},
          item_type = ${itemType},
          unit_id = ${unitId}::uuid,
          lot_tracked = ${lotTracked},
          classification_id = ${classificationId}::uuid,
          updated_by = ${context.userId}::uuid,
          updated_at = now()
      where tenant_id = ${context.tenantId}::uuid and id = ${itemId}::uuid
    `);
  } catch (error) {
    if (isUniqueViolation(error, "catalog_items_sku_uidx")) {
      throw duplicateSkuError();
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "catalog_item.updated",
    entity: "catalog_item",
    entityId: itemId,
  });
  return getItem(tx, context, itemId);
}

export async function correctConfirmedItem(
  tx: TenantTx,
  context: TenantContext,
  itemId: string,
  input: {
    name?: string;
    unitId?: string;
    sku?: string;
    itemType?: string;
    lotTracked?: boolean;
    classificationId?: string;
  },
): Promise<CatalogItemRecord> {
  await requireCatalogActive(tx, context);
  const current = await loadItem(tx, context, itemId);
  if (current.status !== "confirmado") {
    throw new AppError(409, "conflict", "Solo un artículo confirmado admite corrección de nombre o unidad.");
  }
  if (input.sku !== undefined && normalizeSku(input.sku) !== current.sku) {
    throw new AppError(409, "conflict", "El SKU de un artículo confirmado no cambia.");
  }
  if (input.itemType !== undefined && input.itemType !== current.item_type) {
    throw new AppError(409, "conflict", "El tipo de un artículo confirmado no cambia.");
  }
  if (input.lotTracked !== undefined && input.lotTracked !== current.lot_tracked) {
    throw new AppError(409, "conflict", "El control por lote de un artículo confirmado no cambia.");
  }
  if (input.classificationId !== undefined && input.classificationId !== current.classification_id) {
    throw new AppError(409, "conflict", "La clasificación de un artículo confirmado no cambia.");
  }
  const name = input.name === undefined ? current.name : requireName(input.name);
  const unitId = input.unitId ?? current.unit_id;
  await requireActiveUnit(tx, context, unitId);
  await tx.execute(sql`
    update catalog_items
    set name = ${name},
        unit_id = ${unitId}::uuid,
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${itemId}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "catalog_item.corrected",
    entity: "catalog_item",
    entityId: itemId,
    metadata: {
      previousName: current.name,
      name,
      previousUnitId: current.unit_id,
      unitId,
      previousUnitCode: current.unit_code,
    },
  });
  return getItem(tx, context, itemId);
}

export async function confirmItem(
  tx: TenantTx,
  context: TenantContext,
  itemId: string,
): Promise<CatalogItemRecord> {
  await requireCatalogActive(tx, context);
  const current = await loadItem(tx, context, itemId);
  if (current.status !== "borrador") {
    throw new AppError(409, "conflict", "Solo un borrador se puede confirmar.");
  }
  if (!current.sku || !current.name.trim()) {
    throw new AppError(400, "bad_request", "Faltan datos para confirmar el artículo.");
  }
  requireLot(requireItemType(current.item_type), current.lot_tracked);
  await requireActiveUnit(tx, context, current.unit_id);
  await requireActiveClassification(tx, context, current.classification_id);
  await tx.execute(sql`
    update catalog_items
    set status = 'confirmado',
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${itemId}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "catalog_item.confirmed",
    entity: "catalog_item",
    entityId: itemId,
  });
  return getItem(tx, context, itemId);
}

export async function discardItem(
  tx: TenantTx,
  context: TenantContext,
  itemId: string,
): Promise<CatalogItemRecord> {
  await requireCatalogActive(tx, context);
  const current = await loadItem(tx, context, itemId);
  if (current.status !== "borrador") {
    throw new AppError(409, "conflict", "Solo un borrador se puede descartar.");
  }
  await tx.execute(sql`
    update catalog_items
    set status = 'descartado',
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${itemId}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "catalog_item.discarded",
    entity: "catalog_item",
    entityId: itemId,
  });
  return getItem(tx, context, itemId);
}

export async function voidItem(
  tx: TenantTx,
  context: TenantContext,
  itemId: string,
  reason: string,
): Promise<CatalogItemRecord> {
  await requireCatalogActive(tx, context);
  const motive = reason.trim();
  if (!motive) {
    throw new AppError(400, "bad_request", "La anulación exige un motivo.");
  }
  const current = await loadItem(tx, context, itemId);
  if (current.status !== "confirmado") {
    throw new AppError(409, "conflict", "Solo un artículo confirmado se puede anular.");
  }
  // Con Almacén inactivo no se consulta existencia (SPEC-CATALOGO §3.12).
  if (
    (await ModuleRegistryService.isActive(tx, context, "inventory")) &&
    (await InventoryService.productHasOnHand(tx, context, itemId))
  ) {
    throw new AppError(409, "conflict", "No se puede anular un producto con existencia en Almacén.");
  }
  await tx.execute(sql`
    update catalog_items
    set status = 'anulado',
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${itemId}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "catalog_item.voided",
    entity: "catalog_item",
    entityId: itemId,
    reason: motive,
  });
  return getItem(tx, context, itemId);
}

export function patchPermissionForStatus(status: string): string {
  if (status === "borrador") {
    return "catalog.items.draft";
  }
  return "catalog.items.edit";
}
