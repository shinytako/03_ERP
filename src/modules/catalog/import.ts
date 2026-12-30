import { sql } from "drizzle-orm";
import { z } from "zod";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { uuidv7 } from "@/core/ids";
import { ModuleRegistryService } from "@/core/modules/registry";
import type { ImportRowError, ParsedSheet } from "@/core/import/types";
import { isRowEmpty } from "@/core/import/cell-text";
import { CATALOG_MODULE_KEY } from "./manifest";
import { normalizeClassificationCode, normalizeSku, normalizeUnitCode } from "./normalize";

const catalogRowSchema = z.object({
  sku: z.string().min(1),
  name: z.string().trim().min(1),
  itemType: z.enum(["producto", "servicio"]),
  unitCode: z.string().min(1),
  lotTracked: z.boolean(),
  classificationCode: z.string().min(1),
});

const HEADERS = [
  "sku",
  "nombre",
  "tipo",
  "código de unidad",
  "lote",
  "código de clasificación",
] as const;

export type CatalogImportRow = {
  row: number;
  sku: string;
  name: string;
  itemType: "producto" | "servicio";
  unitCode: string;
  lotTracked: boolean;
  classificationCode: string;
};

function headerIndex(header: Array<string | null>, expected: string): number {
  return header.findIndex((cell) => (cell ?? "").trim().toLowerCase() === expected);
}

function parseItemType(value: string | null): "producto" | "servicio" | null {
  const normalized = (value ?? "").trim().toLowerCase();
  if (normalized === "producto") {
    return "producto";
  }
  if (normalized === "servicio") {
    return "servicio";
  }
  return null;
}

function parseLot(value: string | null): boolean | null {
  const normalized = (value ?? "").trim().toLowerCase();
  if (normalized === "sí" || normalized === "si") {
    return true;
  }
  if (normalized === "no") {
    return false;
  }
  return null;
}

export function validateCatalogSheet(sheet: ParsedSheet): {
  rows: CatalogImportRow[];
  errors: ImportRowError[];
} {
  const errors: ImportRowError[] = [];
  const header = sheet.rows[0] ?? [];
  const skuIdx = headerIndex(header, HEADERS[0]);
  const nameIdx = headerIndex(header, HEADERS[1]);
  const typeIdx = headerIndex(header, HEADERS[2]);
  const unitIdx = headerIndex(header, HEADERS[3]);
  const lotIdx = headerIndex(header, HEADERS[4]);
  const classificationIdx = headerIndex(header, HEADERS[5]);
  if (
    skuIdx < 0 ||
    nameIdx < 0 ||
    typeIdx < 0 ||
    unitIdx < 0 ||
    lotIdx < 0 ||
    classificationIdx < 0
  ) {
    return {
      rows: [],
      errors: [
        {
          row: 1,
          code: "headers",
          message:
            "La plantilla debe traer SKU, Nombre, Tipo, Código de unidad, Lote y Código de clasificación.",
        },
      ],
    };
  }

  const rows: CatalogImportRow[] = [];
  const seen = new Map<string, number>();
  sheet.rows.slice(1).forEach((raw, index) => {
    const rowNumber = index + 2;
    if (isRowEmpty(raw)) {
      return;
    }
    const sku = normalizeSku(raw[skuIdx] ?? "");
    const name = (raw[nameIdx] ?? "").trim();
    const itemType = parseItemType(raw[typeIdx] ?? null);
    const unitCode = normalizeUnitCode(raw[unitIdx] ?? "");
    const lotTracked = parseLot(raw[lotIdx] ?? null);
    const classificationCode = normalizeClassificationCode(raw[classificationIdx] ?? "");

    if (!sku) {
      errors.push({
        row: rowNumber,
        column: "SKU",
        code: "required",
        message: "El SKU es obligatorio.",
      });
    } else {
      const previous = seen.get(sku);
      if (previous) {
        errors.push({
          row: rowNumber,
          column: "SKU",
          code: "duplicate",
          message: "El SKU está duplicado en el archivo.",
        });
      } else {
        seen.set(sku, rowNumber);
      }
    }
    if (!name) {
      errors.push({
        row: rowNumber,
        column: "Nombre",
        code: "required",
        message: "El nombre es obligatorio.",
      });
    }
    if (!itemType) {
      errors.push({
        row: rowNumber,
        column: "Tipo",
        code: "invalid_type",
        message: "El tipo debe ser Producto o Servicio.",
      });
    }
    if (!unitCode) {
      errors.push({
        row: rowNumber,
        column: "Código de unidad",
        code: "required",
        message: "El código de unidad es obligatorio.",
      });
    }
    if (lotTracked === null) {
      errors.push({
        row: rowNumber,
        column: "Lote",
        code: "invalid_type",
        message: "El lote debe ser Sí o No.",
      });
    }
    if (!classificationCode) {
      errors.push({
        row: rowNumber,
        column: "Código de clasificación",
        code: "required",
        message: "El código de clasificación es obligatorio.",
      });
    }
    if (itemType === "servicio" && lotTracked === true) {
      errors.push({
        row: rowNumber,
        column: "Lote",
        code: "service_lot",
        message: "Un servicio solo acepta lote No.",
      });
    }
    if (
      sku &&
      name &&
      itemType &&
      unitCode &&
      lotTracked !== null &&
      classificationCode &&
      !(itemType === "servicio" && lotTracked)
    ) {
      const parsed = catalogRowSchema.safeParse({
        sku,
        name,
        itemType,
        unitCode,
        lotTracked,
        classificationCode,
      });
      if (!parsed.success) {
        errors.push({
          row: rowNumber,
          code: "invalid_row",
          message: "La fila no cumple el esquema de la plantilla.",
        });
      } else {
        rows.push({
          row: rowNumber,
          sku,
          name,
          itemType,
          unitCode,
          lotTracked,
          classificationCode,
        });
      }
    }
  });

  return { rows, errors };
}

export async function validateCatalogAgainstDb(
  tx: TenantTx,
  context: TenantContext,
  rows: CatalogImportRow[],
): Promise<ImportRowError[]> {
  if (!(await ModuleRegistryService.isActive(tx, context, CATALOG_MODULE_KEY))) {
    return [{ row: 0, code: "module", message: "Ese módulo no está activo." }];
  }
  const errors: ImportRowError[] = [];
  for (const row of rows) {
    const sku = await tx.execute<{ id: string }>(sql`
      select id from catalog_items
      where tenant_id = ${context.tenantId}::uuid and sku = ${row.sku}
      limit 1
    `);
    if (sku[0]) {
      errors.push({
        row: row.row,
        column: "SKU",
        code: "duplicate",
        message: "El SKU ya existe en esta empresa.",
      });
    }
    const unit = await tx.execute<{ id: string; status: string }>(sql`
      select id, status from catalog_units
      where tenant_id = ${context.tenantId}::uuid and code = ${row.unitCode}
      limit 1
    `);
    if (!unit[0]) {
      errors.push({
        row: row.row,
        column: "Código de unidad",
        code: "missing_unit",
        message: "La unidad no existe en esta empresa.",
      });
    } else if (unit[0].status !== "activa") {
      errors.push({
        row: row.row,
        column: "Código de unidad",
        code: "inactive_unit",
        message: "La unidad no está activa.",
      });
    }
    const classification = await tx.execute<{ id: string; status: string }>(sql`
      select id, status from catalog_classifications
      where tenant_id = ${context.tenantId}::uuid and code = ${row.classificationCode}
      limit 1
    `);
    if (!classification[0]) {
      errors.push({
        row: row.row,
        column: "Código de clasificación",
        code: "missing_classification",
        message: "La clasificación no existe en esta empresa.",
      });
    } else if (classification[0].status !== "activa") {
      errors.push({
        row: row.row,
        column: "Código de clasificación",
        code: "inactive_classification",
        message: "La clasificación no está activa.",
      });
    }
  }
  return errors;
}

export async function insertImportedItems(
  tx: TenantTx,
  context: TenantContext,
  rows: CatalogImportRow[],
): Promise<number> {
  for (const row of rows) {
    const unit = await tx.execute<{ id: string }>(sql`
      select id from catalog_units
      where tenant_id = ${context.tenantId}::uuid and code = ${row.unitCode} and status = 'activa'
      limit 1
    `);
    const unitId = unit[0]?.id;
    if (!unitId) {
      throw new Error("La unidad dejó de estar disponible.");
    }
    const classification = await tx.execute<{ id: string }>(sql`
      select id from catalog_classifications
      where tenant_id = ${context.tenantId}::uuid
        and code = ${row.classificationCode}
        and status = 'activa'
      limit 1
    `);
    const classificationId = classification[0]?.id;
    if (!classificationId) {
      throw new Error("La clasificación dejó de estar disponible.");
    }
    const id = uuidv7();
    await tx.execute(sql`
      insert into catalog_items (
        id, tenant_id, sku, name, item_type, unit_id, lot_tracked, classification_id, status,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${row.sku},
        ${row.name},
        ${row.itemType},
        ${unitId}::uuid,
        ${row.lotTracked},
        ${classificationId}::uuid,
        'confirmado',
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
  }
  return rows.length;
}
