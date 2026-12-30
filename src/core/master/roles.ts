import { sql } from "drizzle-orm";
import { AuditService } from "../audit/record.ts";
import type { TenantContext, TenantTx } from "../db/tx.ts";
import { isUniqueViolation } from "../db/unique.ts";
import { AppError } from "../http/errors.ts";
import { uuidv7 } from "../ids.ts";
import { assertCompanyHasAdmin } from "./last-admin.ts";

export type RoleListItem = {
  id: string;
  code: string;
  name: string;
  isSeed: boolean;
  status: string;
};

export type RoleRecord = RoleListItem & { permissionCodes: string[] };

export type PermissionItem = { code: string; description: string };

type RoleRow = {
  id: string;
  code: string;
  name: string;
  is_seed: boolean;
  status: string;
};

function mapRole(row: RoleRow): RoleListItem {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    isSeed: row.is_seed,
    status: row.status,
  };
}

async function permissionCodesOf(
  tx: TenantTx,
  context: TenantContext,
  roleId: string,
): Promise<string[]> {
  const rows = await tx.execute<{ permission_code: string }>(sql`
    select permission_code from role_permissions
    where tenant_id = ${context.tenantId}::uuid and role_id = ${roleId}::uuid
    order by permission_code
  `);
  return rows.map((row) => row.permission_code);
}

async function replacePermissions(
  tx: TenantTx,
  context: TenantContext,
  roleId: string,
  permissionCodes: string[],
): Promise<void> {
  const uniqueCodes = [...new Set(permissionCodes)];
  for (const code of uniqueCodes) {
    const found = await tx.execute<{ code: string }>(sql`
      select code from permissions where code = ${code}
    `);
    if (!found[0]) {
      throw new AppError(400, "bad_request", "Uno de los permisos no existe.");
    }
  }
  await tx.execute(sql`
    delete from role_permissions
    where tenant_id = ${context.tenantId}::uuid and role_id = ${roleId}::uuid
  `);
  for (const code of uniqueCodes) {
    await tx.execute(sql`
      insert into role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
      values (${context.tenantId}::uuid, ${roleId}::uuid, ${code}, ${context.userId}::uuid, now())
    `);
  }
}

export async function listPermissions(tx: TenantTx): Promise<{ items: PermissionItem[] }> {
  const rows = await tx.execute<PermissionItem>(sql`
    select code, description from permissions order by code
  `);
  return { items: rows };
}

export async function listRoles(
  tx: TenantTx,
  context: TenantContext,
): Promise<{ items: RoleListItem[] }> {
  const rows = await tx.execute<RoleRow>(sql`
    select id, code, name, is_seed, status from roles
    where tenant_id = ${context.tenantId}::uuid
    order by code
  `);
  return { items: rows.map(mapRole) };
}

export async function getRole(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<RoleRecord> {
  const rows = await tx.execute<RoleRow>(sql`
    select id, code, name, is_seed, status from roles
    where id = ${id}::uuid and tenant_id = ${context.tenantId}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "El rol no existe.");
  }
  return { ...mapRole(row), permissionCodes: await permissionCodesOf(tx, context, id) };
}

export async function createRole(
  tx: TenantTx,
  context: TenantContext,
  input: { code: string; name: string; permissionCodes: string[] },
): Promise<RoleRecord> {
  const code = input.code.trim().toLowerCase();
  const name = input.name.trim();
  if (!code) {
    throw new AppError(400, "bad_request", "El código del rol es obligatorio.");
  }
  if (!name) {
    throw new AppError(400, "bad_request", "El nombre del rol es obligatorio.");
  }
  const id = uuidv7();
  try {
    await tx.execute(sql`
      insert into roles (
        id, tenant_id, code, name, is_seed, status, created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid, ${context.tenantId}::uuid, ${code}, ${name}, false, 'activo',
        ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
      )
    `);
  } catch (error) {
    if (isUniqueViolation(error, "roles_tenant_code_uidx")) {
      throw new AppError(409, "conflict", "Ya existe un rol con ese código.");
    }
    throw error;
  }
  await replacePermissions(tx, context, id, input.permissionCodes);
  await assertCompanyHasAdmin(tx, context.tenantId);
  await AuditService.record(tx, context, {
    action: "role.created",
    entity: "role",
    entityId: id,
    metadata: { code, name, permissionCodes: input.permissionCodes },
  });
  return getRole(tx, context, id);
}

export async function updateRole(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: { name?: string; status?: string; permissionCodes?: string[] },
): Promise<RoleRecord> {
  const current = await getRole(tx, context, id);
  const name = input.name !== undefined ? input.name.trim() : current.name;
  const status = input.status ?? current.status;
  if (!name) {
    throw new AppError(400, "bad_request", "El nombre del rol es obligatorio.");
  }
  if (status !== "activo" && status !== "inactivo") {
    throw new AppError(400, "bad_request", "El estado del rol no es válido.");
  }
  await tx.execute(sql`
    update roles
    set name = ${name},
        status = ${status},
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where id = ${id}::uuid and tenant_id = ${context.tenantId}::uuid
  `);
  if (input.permissionCodes) {
    await replacePermissions(tx, context, id, input.permissionCodes);
  }
  await assertCompanyHasAdmin(tx, context.tenantId);
  await AuditService.record(tx, context, {
    action: input.permissionCodes ? "role.permissions_changed" : "role.updated",
    entity: "role",
    entityId: id,
    metadata: {
      name,
      status,
      permissionCodes: input.permissionCodes ?? current.permissionCodes,
    },
  });
  return getRole(tx, context, id);
}
