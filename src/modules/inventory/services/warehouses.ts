import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { isUniqueViolation } from "@/core/db/unique";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { uuidv7 } from "@/core/ids";
import { getUser } from "@/core/master/users";
import { normalizeCode } from "../normalize";
import { hasPermission, requireInventoryActive } from "./access";

export type WarehouseItem = {
  id: string;
  code: string;
  name: string;
  status: string;
  assigned: boolean;
};

export type WarehouseRecord = WarehouseItem & { userIds: string[] };

type WarehouseRow = {
  id: string;
  code: string;
  name: string;
  status: string;
  assigned: boolean;
};

const MANAGE = "inventory.warehouses.manage";

function mapWarehouse(row: WarehouseRow): WarehouseItem {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    status: row.status,
    assigned: row.assigned,
  };
}

function requireName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new AppError(400, "bad_request", "El nombre del almacén es obligatorio.");
  }
  return trimmed;
}

async function loadWarehouse(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<WarehouseRow> {
  const rows = await tx.execute<WarehouseRow>(sql`
    select w.id, w.code, w.name, w.status,
           exists (
             select 1 from user_warehouses uw
             where uw.warehouse_id = w.id
               and uw.user_id = ${context.userId}::uuid
               and uw.revoked_at is null
           ) as assigned
    from warehouses w
    where w.tenant_id = ${context.tenantId}::uuid and w.id = ${id}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "El almacén no existe.");
  }
  return row;
}

async function assignedUserIds(
  tx: TenantTx,
  context: TenantContext,
  warehouseId: string,
): Promise<string[]> {
  const rows = await tx.execute<{ user_id: string }>(sql`
    select user_id from user_warehouses
    where tenant_id = ${context.tenantId}::uuid
      and warehouse_id = ${warehouseId}::uuid
      and revoked_at is null
    order by user_id
  `);
  return rows.map((row) => row.user_id);
}

export async function listWarehouses(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: WarehouseItem[]; next_cursor: string | null }> {
  await requireInventoryActive(tx, context);
  const seesAll = await hasPermission(tx, context, MANAGE);
  const rows = await tx.execute<WarehouseRow>(sql`
    select w.id, w.code, w.name, w.status, (uw.user_id is not null) as assigned
    from warehouses w
    left join user_warehouses uw
      on uw.warehouse_id = w.id
      and uw.user_id = ${context.userId}::uuid
      and uw.revoked_at is null
    where w.tenant_id = ${context.tenantId}::uuid
      and (${seesAll}::boolean or uw.user_id is not null)
      and (${input.cursor ?? null}::uuid is null or w.id > ${input.cursor ?? null}::uuid)
    order by w.id
    limit ${input.limit + 1}
  `);
  return pageOf(rows.map(mapWarehouse), input.limit);
}

export async function getWarehouse(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<WarehouseRecord> {
  await requireInventoryActive(tx, context);
  const row = await loadWarehouse(tx, context, id);
  const seesAll = await hasPermission(tx, context, MANAGE);
  if (!seesAll && !row.assigned) {
    throw new AppError(403, "forbidden", "No tienes asignado ese almacén.");
  }
  return {
    ...mapWarehouse(row),
    userIds: seesAll ? await assignedUserIds(tx, context, id) : [],
  };
}

export async function createWarehouse(
  tx: TenantTx,
  context: TenantContext,
  input: { code: string; name: string },
): Promise<WarehouseRecord> {
  await requireInventoryActive(tx, context);
  const code = normalizeCode(input.code);
  if (!code) {
    throw new AppError(400, "bad_request", "El código del almacén es obligatorio.");
  }
  const name = requireName(input.name);
  const id = uuidv7();
  try {
    await tx.execute(sql`
      insert into warehouses (
        id, tenant_id, code, name, status, created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid, ${context.tenantId}::uuid, ${code}, ${name}, 'activo',
        ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
      )
    `);
  } catch (error) {
    if (isUniqueViolation(error, "warehouses_code_uidx")) {
      throw new AppError(409, "conflict", "Ya existe un almacén con ese código.");
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "warehouse.created",
    entity: "warehouse",
    entityId: id,
    metadata: { code, name },
  });
  return getWarehouse(tx, context, id);
}

export async function updateWarehouse(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: { name?: string; status?: string; code?: string },
): Promise<WarehouseRecord> {
  await requireInventoryActive(tx, context);
  if (input.code !== undefined) {
    throw new AppError(409, "conflict", "El código del almacén no se corrige después del alta.");
  }
  // Espera a las confirmaciones en curso antes de revisar la existencia.
  await tx.execute(sql`
    select id from warehouses
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
    for update
  `);
  const current = await loadWarehouse(tx, context, id);
  const name = input.name === undefined ? current.name : requireName(input.name);
  const status = input.status ?? current.status;
  if (status !== "activo" && status !== "inactivo") {
    throw new AppError(400, "bad_request", "El estado del almacén no es válido.");
  }
  if (current.status === "activo" && status === "inactivo") {
    const stock = await tx.execute<{ found: number }>(sql`
      select 1 as found from inventory_balances
      where tenant_id = ${context.tenantId}::uuid
        and warehouse_id = ${id}::uuid
        and quantity <> 0
      limit 1
    `);
    if (stock[0]) {
      throw new AppError(409, "conflict", "No se puede inactivar un almacén con existencia.");
    }
  }
  await tx.execute(sql`
    update warehouses
    set name = ${name}, status = ${status}, updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: status === current.status ? "warehouse.updated" : "warehouse.status_changed",
    entity: "warehouse",
    entityId: id,
    metadata: { previousName: current.name, name, previousStatus: current.status, status },
  });
  return getWarehouse(tx, context, id);
}

export async function assignWarehouseUsers(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  userIds: string[],
): Promise<{ userIds: string[] }> {
  await requireInventoryActive(tx, context);
  await loadWarehouse(tx, context, id);
  const wanted = [...new Set(userIds.map((userId) => userId.toLowerCase()))].sort();
  for (const userId of wanted) {
    await getUser(tx, context, userId);
  }
  const previous = await assignedUserIds(tx, context, id);
  for (const userId of previous.filter((value) => !wanted.includes(value))) {
    await tx.execute(sql`
      update user_warehouses set revoked_at = now()
      where tenant_id = ${context.tenantId}::uuid
        and warehouse_id = ${id}::uuid
        and user_id = ${userId}::uuid
    `);
  }
  for (const userId of wanted.filter((value) => !previous.includes(value))) {
    await tx.execute(sql`
      insert into user_warehouses (tenant_id, user_id, warehouse_id, created_by, created_at)
      values (
        ${context.tenantId}::uuid, ${userId}::uuid, ${id}::uuid, ${context.userId}::uuid, now()
      )
      on conflict (user_id, warehouse_id) do update set revoked_at = null
    `);
  }
  await AuditService.record(tx, context, {
    action: "warehouse.users_assigned",
    entity: "warehouse",
    entityId: id,
    metadata: { previousUserIds: previous, userIds: wanted },
  });
  return { userIds: wanted };
}
