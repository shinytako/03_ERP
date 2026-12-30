import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { isUniqueViolation } from "@/core/db/unique";
import { AppError } from "@/core/http/errors";
import { uuidv7 } from "@/core/ids";
import { ModuleRegistryService } from "@/core/modules/registry";
import { CATALOG_MODULE_KEY, CATALOG_SEED_CLASSIFICATIONS } from "../manifest";
import { normalizeClassificationCode } from "../normalize";

export type ClassificationRecord = {
  id: string;
  code: string;
  name: string;
  manufacturable: boolean;
  status: string;
};

type ClassificationRow = {
  id: string;
  code: string;
  name: string;
  manufacturable: boolean;
  status: string;
};

function mapClassification(row: ClassificationRow): ClassificationRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    manufacturable: row.manufacturable,
    status: row.status,
  };
}

async function requireCatalogActive(tx: TenantTx, context: TenantContext): Promise<void> {
  if (!(await ModuleRegistryService.isActive(tx, context, CATALOG_MODULE_KEY))) {
    throw new AppError(403, "forbidden", "Ese módulo no está activo.");
  }
}

async function loadClassification(
  tx: TenantTx,
  context: TenantContext,
  classificationId: string,
): Promise<ClassificationRow> {
  const rows = await tx.execute<ClassificationRow>(sql`
    select id, code, name, manufacturable, status
    from catalog_classifications
    where tenant_id = ${context.tenantId}::uuid and id = ${classificationId}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "La clasificación no existe.");
  }
  return row;
}

function requireClassificationName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new AppError(400, "bad_request", "El nombre de la clasificación es obligatorio.");
  }
  return trimmed;
}

export async function requireActiveClassification(
  tx: TenantTx,
  context: TenantContext,
  classificationId: string,
): Promise<ClassificationRow> {
  const classification = await loadClassification(tx, context, classificationId);
  if (classification.status !== "activa") {
    throw new AppError(409, "conflict", "La clasificación no está activa.");
  }
  return classification;
}

export async function seedCatalogClassifications(
  tx: TenantTx,
  context: TenantContext,
): Promise<void> {
  await requireCatalogActive(tx, context);
  for (const seed of CATALOG_SEED_CLASSIFICATIONS) {
    const existing = await tx.execute<{ id: string }>(sql`
      select id from catalog_classifications
      where tenant_id = ${context.tenantId}::uuid and code = ${seed.code}
    `);
    if (existing[0]) {
      continue;
    }
    const id = uuidv7();
    await tx.execute(sql`
      insert into catalog_classifications (
        id, tenant_id, code, name, manufacturable, status,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${seed.code},
        ${seed.name},
        ${seed.manufacturable},
        'activa',
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
    await AuditService.record(tx, context, {
      action: "catalog_classification.created",
      entity: "catalog_classification",
      entityId: id,
      metadata: {
        code: seed.code,
        name: seed.name,
        manufacturable: seed.manufacturable,
        seed: true,
      },
    });
  }
}

export async function listClassifications(
  tx: TenantTx,
  context: TenantContext,
): Promise<{ items: ClassificationRecord[] }> {
  await requireCatalogActive(tx, context);
  const rows = await tx.execute<ClassificationRow>(sql`
    select id, code, name, manufacturable, status
    from catalog_classifications
    where tenant_id = ${context.tenantId}::uuid
    order by code
  `);
  return { items: rows.map(mapClassification) };
}

export async function createClassification(
  tx: TenantTx,
  context: TenantContext,
  input: { code: string; name: string; manufacturable: boolean },
): Promise<ClassificationRecord> {
  await requireCatalogActive(tx, context);
  const code = normalizeClassificationCode(input.code);
  if (!code) {
    throw new AppError(400, "bad_request", "El código de la clasificación es obligatorio.");
  }
  const name = requireClassificationName(input.name);
  const id = uuidv7();
  try {
    await tx.execute(sql`
      insert into catalog_classifications (
        id, tenant_id, code, name, manufacturable, status,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${code},
        ${name},
        ${input.manufacturable},
        'activa',
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
  } catch (error) {
    if (isUniqueViolation(error, "catalog_classifications_code_uidx")) {
      throw new AppError(409, "conflict", "Ese código de clasificación ya existe en esta empresa.");
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "catalog_classification.created",
    entity: "catalog_classification",
    entityId: id,
    metadata: { code, name, manufacturable: input.manufacturable },
  });
  return mapClassification(await loadClassification(tx, context, id));
}

export async function updateClassification(
  tx: TenantTx,
  context: TenantContext,
  classificationId: string,
  input: { name?: string; manufacturable?: boolean; status?: string; code?: string },
): Promise<ClassificationRecord> {
  await requireCatalogActive(tx, context);
  if (input.code !== undefined) {
    throw new AppError(409, "conflict", "El código de la clasificación no se corrige después del alta.");
  }
  const current = await loadClassification(tx, context, classificationId);
  const name = input.name === undefined ? current.name : requireClassificationName(input.name);
  const manufacturable =
    input.manufacturable === undefined ? current.manufacturable : input.manufacturable;
  const status = input.status ?? current.status;
  if (status !== "activa" && status !== "inactiva") {
    throw new AppError(400, "bad_request", "El estado de la clasificación no es válido.");
  }
  if (current.status === "activa" && status === "inactiva") {
    const used = await tx.execute<{ id: string }>(sql`
      select id from catalog_items
      where tenant_id = ${context.tenantId}::uuid
        and classification_id = ${classificationId}::uuid
        and status = 'confirmado'
      limit 1
    `);
    if (used[0]) {
      throw new AppError(
        409,
        "conflict",
        "No se puede inactivar una clasificación usada por un producto o servicio confirmado.",
      );
    }
  }
  await tx.execute(sql`
    update catalog_classifications
    set name = ${name},
        manufacturable = ${manufacturable},
        status = ${status},
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${classificationId}::uuid
  `);
  if (name !== current.name || manufacturable !== current.manufacturable) {
    await AuditService.record(tx, context, {
      action: "catalog_classification.updated",
      entity: "catalog_classification",
      entityId: classificationId,
      metadata: {
        previousName: current.name,
        name,
        previousManufacturable: current.manufacturable,
        manufacturable,
      },
    });
  }
  if (status !== current.status) {
    await AuditService.record(tx, context, {
      action: "catalog_classification.status_changed",
      entity: "catalog_classification",
      entityId: classificationId,
      metadata: { previousStatus: current.status, status },
    });
  }
  return mapClassification(await loadClassification(tx, context, classificationId));
}
