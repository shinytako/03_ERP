import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { isUniqueViolation } from "@/core/db/unique";
import { AppError } from "@/core/http/errors";
import { uuidv7 } from "@/core/ids";
import { ModuleRegistryService } from "@/core/modules/registry";
import { CATALOG_MODULE_KEY, CATALOG_SEED_UNITS } from "../manifest";
import { normalizeUnitCode } from "../normalize";

export type UnitRecord = {
  id: string;
  code: string;
  name: string;
  status: string;
};

type UnitRow = {
  id: string;
  code: string;
  name: string;
  status: string;
};

function mapUnit(row: UnitRow): UnitRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    status: row.status,
  };
}

async function requireCatalogActive(tx: TenantTx, context: TenantContext): Promise<void> {
  if (!(await ModuleRegistryService.isActive(tx, context, CATALOG_MODULE_KEY))) {
    throw new AppError(403, "forbidden", "Ese módulo no está activo.");
  }
}

async function loadUnit(tx: TenantTx, context: TenantContext, unitId: string): Promise<UnitRow> {
  const rows = await tx.execute<UnitRow>(sql`
    select id, code, name, status
    from catalog_units
    where tenant_id = ${context.tenantId}::uuid and id = ${unitId}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "La unidad de medida no existe.");
  }
  return row;
}

function requireUnitName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new AppError(400, "bad_request", "El nombre de la unidad es obligatorio.");
  }
  return trimmed;
}

export async function requireActiveUnit(
  tx: TenantTx,
  context: TenantContext,
  unitId: string,
): Promise<UnitRow> {
  const unit = await loadUnit(tx, context, unitId);
  if (unit.status !== "activa") {
    throw new AppError(409, "conflict", "La unidad de medida no está activa.");
  }
  return unit;
}

export async function seedCatalogUnits(tx: TenantTx, context: TenantContext): Promise<void> {
  await requireCatalogActive(tx, context);
  for (const seed of CATALOG_SEED_UNITS) {
    const existing = await tx.execute<{ id: string }>(sql`
      select id from catalog_units
      where tenant_id = ${context.tenantId}::uuid and code = ${seed.code}
    `);
    if (existing[0]) {
      continue;
    }
    const id = uuidv7();
    await tx.execute(sql`
      insert into catalog_units (
        id, tenant_id, code, name, status,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${seed.code},
        ${seed.name},
        'activa',
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
    await AuditService.record(tx, context, {
      action: "catalog_unit.created",
      entity: "catalog_unit",
      entityId: id,
      metadata: { code: seed.code, name: seed.name, seed: true },
    });
  }
}

export async function listUnits(
  tx: TenantTx,
  context: TenantContext,
): Promise<{ items: UnitRecord[] }> {
  await requireCatalogActive(tx, context);
  const rows = await tx.execute<UnitRow>(sql`
    select id, code, name, status
    from catalog_units
    where tenant_id = ${context.tenantId}::uuid
    order by code
  `);
  return { items: rows.map(mapUnit) };
}

export async function createUnit(
  tx: TenantTx,
  context: TenantContext,
  input: { code: string; name: string },
): Promise<UnitRecord> {
  await requireCatalogActive(tx, context);
  const code = normalizeUnitCode(input.code);
  if (!code) {
    throw new AppError(400, "bad_request", "El código de la unidad es obligatorio.");
  }
  const name = requireUnitName(input.name);
  const id = uuidv7();
  try {
    await tx.execute(sql`
      insert into catalog_units (
        id, tenant_id, code, name, status,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${code},
        ${name},
        'activa',
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
  } catch (error) {
    if (isUniqueViolation(error, "catalog_units_code_uidx")) {
      throw new AppError(409, "conflict", "Ese código de unidad ya existe en esta empresa.");
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "catalog_unit.created",
    entity: "catalog_unit",
    entityId: id,
    metadata: { code, name },
  });
  return mapUnit(await loadUnit(tx, context, id));
}

export async function updateUnit(
  tx: TenantTx,
  context: TenantContext,
  unitId: string,
  input: { name?: string; status?: string; code?: string },
): Promise<UnitRecord> {
  await requireCatalogActive(tx, context);
  if (input.code !== undefined) {
    throw new AppError(409, "conflict", "El código de la unidad no se corrige después del alta.");
  }
  const current = await loadUnit(tx, context, unitId);
  const name = input.name === undefined ? current.name : requireUnitName(input.name);
  const status = input.status ?? current.status;
  if (status !== "activa" && status !== "inactiva") {
    throw new AppError(400, "bad_request", "El estado de la unidad no es válido.");
  }
  if (current.status === "activa" && status === "inactiva") {
    const used = await tx.execute<{ id: string }>(sql`
      select id from catalog_items
      where tenant_id = ${context.tenantId}::uuid
        and unit_id = ${unitId}::uuid
        and status = 'confirmado'
      limit 1
    `);
    if (used[0]) {
      throw new AppError(
        409,
        "conflict",
        "No se puede inactivar una unidad usada por un artículo confirmado.",
      );
    }
  }
  await tx.execute(sql`
    update catalog_units
    set name = ${name},
        status = ${status},
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${unitId}::uuid
  `);
  if (name !== current.name) {
    await AuditService.record(tx, context, {
      action: "catalog_unit.updated",
      entity: "catalog_unit",
      entityId: unitId,
      metadata: { previousName: current.name, name },
    });
  }
  if (status !== current.status) {
    await AuditService.record(tx, context, {
      action: "catalog_unit.status_changed",
      entity: "catalog_unit",
      entityId: unitId,
      metadata: { previousStatus: current.status, status },
    });
  }
  return mapUnit(await loadUnit(tx, context, unitId));
}
