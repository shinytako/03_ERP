import { sql } from "drizzle-orm";
import { AuditService } from "../audit/record.ts";
import { recordPlatformAuditTx } from "../audit/platform-tx.ts";
import { generateTemporaryPassword, hashPassword } from "../auth/password.ts";
import type { TenantContext, TenantTx } from "../db/tx.ts";
import { isUniqueViolation } from "../db/unique.ts";
import { AppError } from "../http/errors.ts";
import { pageOf } from "../http/pagination.ts";
import { uuidv7 } from "../ids.ts";
import { normalizeLogin } from "../identity/normalize.ts";
import { assertCompanyHasAdmin } from "./last-admin.ts";

export type UserListItem = {
  id: string;
  login: string;
  displayName: string;
  status: string;
  mustChangePassword: boolean;
};

export type UserRecord = UserListItem & {
  roleIds: string[];
  branchIds: string[];
};

type UserRow = {
  id: string;
  login: string;
  display_name: string;
  status: string;
  must_change_password: boolean;
};

function mapUser(row: UserRow): UserListItem {
  return {
    id: row.id,
    login: row.login,
    displayName: row.display_name,
    status: row.status,
    mustChangePassword: row.must_change_password,
  };
}

async function idsOf(
  tx: TenantTx,
  context: TenantContext,
  userId: string,
  table: "user_roles" | "user_branches",
): Promise<string[]> {
  const rows =
    table === "user_roles"
      ? await tx.execute<{ id: string }>(sql`
          select role_id as id from user_roles
          where tenant_id = ${context.tenantId}::uuid and user_id = ${userId}::uuid
          order by role_id
        `)
      : await tx.execute<{ id: string }>(sql`
          select branch_id as id from user_branches
          where tenant_id = ${context.tenantId}::uuid and user_id = ${userId}::uuid
          order by branch_id
        `);
  return rows.map((row) => row.id);
}

async function replaceRoles(
  tx: TenantTx,
  context: TenantContext,
  userId: string,
  roleIds: string[],
): Promise<void> {
  const uniqueIds = [...new Set(roleIds)];
  for (const roleId of uniqueIds) {
    const roles = await tx.execute<{ id: string }>(sql`
      select id from roles
      where id = ${roleId}::uuid and tenant_id = ${context.tenantId}::uuid
    `);
    if (!roles[0]) {
      throw new AppError(400, "bad_request", "Uno de los roles no pertenece a esta empresa.");
    }
  }
  await tx.execute(sql`
    delete from user_roles
    where tenant_id = ${context.tenantId}::uuid and user_id = ${userId}::uuid
  `);
  for (const roleId of uniqueIds) {
    await tx.execute(sql`
      insert into user_roles (tenant_id, user_id, role_id, created_by, created_at)
      values (${context.tenantId}::uuid, ${userId}::uuid, ${roleId}::uuid, ${context.userId}::uuid, now())
    `);
  }
}

async function replaceBranches(
  tx: TenantTx,
  context: TenantContext,
  userId: string,
  branchIds: string[],
): Promise<void> {
  const uniqueIds = [...new Set(branchIds)];
  for (const branchId of uniqueIds) {
    const branches = await tx.execute<{ id: string }>(sql`
      select id from branches
      where id = ${branchId}::uuid and tenant_id = ${context.tenantId}::uuid
    `);
    if (!branches[0]) {
      throw new AppError(400, "bad_request", "Una de las sucursales no pertenece a esta empresa.");
    }
  }
  await tx.execute(sql`
    delete from user_branches
    where tenant_id = ${context.tenantId}::uuid and user_id = ${userId}::uuid
  `);
  for (const branchId of uniqueIds) {
    await tx.execute(sql`
      insert into user_branches (tenant_id, user_id, branch_id, created_by, created_at)
      values (${context.tenantId}::uuid, ${userId}::uuid, ${branchId}::uuid, ${context.userId}::uuid, now())
    `);
  }
}

export async function listUsers(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: UserListItem[]; next_cursor: string | null }> {
  const rows = input.cursor
    ? await tx.execute<UserRow>(sql`
        select id, login, display_name, status, must_change_password
        from users
        where tenant_id = ${context.tenantId}::uuid and id > ${input.cursor}::uuid
        order by id
        limit ${input.limit + 1}
      `)
    : await tx.execute<UserRow>(sql`
        select id, login, display_name, status, must_change_password
        from users
        where tenant_id = ${context.tenantId}::uuid
        order by id
        limit ${input.limit + 1}
      `);
  return pageOf(rows.map(mapUser), input.limit);
}

export async function getUser(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<UserRecord> {
  const rows = await tx.execute<UserRow>(sql`
    select id, login, display_name, status, must_change_password
    from users
    where id = ${id}::uuid and tenant_id = ${context.tenantId}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "La cuenta no existe.");
  }
  return {
    ...mapUser(row),
    roleIds: await idsOf(tx, context, id, "user_roles"),
    branchIds: await idsOf(tx, context, id, "user_branches"),
  };
}

export async function createUser(
  tx: TenantTx,
  context: TenantContext,
  input: { login: string; displayName: string; roleIds: string[]; branchIds: string[] },
): Promise<{ user: UserRecord; temporaryPassword: string }> {
  const login = normalizeLogin(input.login);
  const displayName = input.displayName.trim();
  if (!login) {
    throw new AppError(400, "bad_request", "El usuario es obligatorio.");
  }
  if (!displayName) {
    throw new AppError(400, "bad_request", "El nombre visible es obligatorio.");
  }
  const id = uuidv7();
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const expires = new Date(Date.now() + 72 * 60 * 60 * 1000);
  try {
    await tx.execute(sql`
      insert into users (
        id, tenant_id, login, display_name, status, must_change_password,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid, ${context.tenantId}::uuid, ${login}, ${displayName}, 'activo', true,
        ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
      )
    `);
  } catch (error) {
    if (isUniqueViolation(error, "users_tenant_login_uidx")) {
      throw new AppError(409, "conflict", "Ya existe una cuenta con ese usuario en esta empresa.");
    }
    throw error;
  }
  await tx.execute(sql`
    select auth_insert_credential(${id}::uuid, ${passwordHash}, ${expires.toISOString()}::timestamptz)
  `);
  await replaceRoles(tx, context, id, input.roleIds);
  await replaceBranches(tx, context, id, input.branchIds);
  await assertCompanyHasAdmin(tx, context.tenantId);
  await AuditService.record(tx, context, {
    action: "user.created",
    entity: "user",
    entityId: id,
    metadata: { login, displayName, roleIds: input.roleIds, branchIds: input.branchIds },
  });
  await recordPlatformAuditTx(tx, {
    action: "account_created",
    tenantId: context.tenantId,
    login,
  });
  return { user: await getUser(tx, context, id), temporaryPassword };
}

export async function updateUser(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: { displayName?: string; roleIds?: string[]; branchIds?: string[] },
): Promise<UserRecord> {
  const current = await getUser(tx, context, id);
  const displayName =
    input.displayName !== undefined ? input.displayName.trim() : current.displayName;
  if (!displayName) {
    throw new AppError(400, "bad_request", "El nombre visible es obligatorio.");
  }
  await tx.execute(sql`
    update users
    set display_name = ${displayName},
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where id = ${id}::uuid and tenant_id = ${context.tenantId}::uuid
  `);
  if (input.roleIds) {
    await replaceRoles(tx, context, id, input.roleIds);
  }
  if (input.branchIds) {
    await replaceBranches(tx, context, id, input.branchIds);
  }
  await assertCompanyHasAdmin(tx, context.tenantId);
  await AuditService.record(tx, context, {
    action: input.roleIds ? "user.roles_changed" : "user.updated",
    entity: "user",
    entityId: id,
    metadata: {
      displayName,
      roleIds: input.roleIds ?? current.roleIds,
      branchIds: input.branchIds ?? current.branchIds,
    },
  });
  return getUser(tx, context, id);
}

export async function blockUser(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  reason: string,
): Promise<UserRecord> {
  const current = await getUser(tx, context, id);
  const trimmed = reason.trim();
  if (!trimmed) {
    throw new AppError(400, "bad_request", "El motivo es obligatorio.");
  }
  if (current.status === "bloqueado") {
    throw new AppError(409, "conflict", "La cuenta ya está bloqueada.");
  }
  await tx.execute(sql`
    update users
    set status = 'bloqueado',
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where id = ${id}::uuid and tenant_id = ${context.tenantId}::uuid
  `);
  await assertCompanyHasAdmin(tx, context.tenantId);
  await AuditService.record(tx, context, {
    action: "user.blocked",
    entity: "user",
    entityId: id,
    reason: trimmed,
  });
  await recordPlatformAuditTx(tx, {
    action: "account_blocked",
    tenantId: context.tenantId,
    login: current.login,
    reason: trimmed,
  });
  return getUser(tx, context, id);
}

export async function unblockUser(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  reason: string,
): Promise<UserRecord> {
  const current = await getUser(tx, context, id);
  const trimmed = reason.trim();
  if (!trimmed) {
    throw new AppError(400, "bad_request", "El motivo es obligatorio.");
  }
  if (current.status === "activo") {
    throw new AppError(409, "conflict", "La cuenta ya está activa.");
  }
  await tx.execute(sql`
    update users
    set status = 'activo',
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where id = ${id}::uuid and tenant_id = ${context.tenantId}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "user.unblocked",
    entity: "user",
    entityId: id,
    reason: trimmed,
  });
  await recordPlatformAuditTx(tx, {
    action: "account_unblocked",
    tenantId: context.tenantId,
    login: current.login,
    reason: trimmed,
  });
  return getUser(tx, context, id);
}

export async function resetUserPassword(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<{ temporaryPassword: string }> {
  const current = await getUser(tx, context, id);
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const expires = new Date(Date.now() + 72 * 60 * 60 * 1000);
  await tx.execute(sql`
    select auth_reset_credential(${id}::uuid, ${passwordHash}, ${expires.toISOString()}::timestamptz)
  `);
  await tx.execute(sql`
    update users
    set must_change_password = true,
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where id = ${id}::uuid and tenant_id = ${context.tenantId}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "user.password_reset",
    entity: "user",
    entityId: id,
  });
  await recordPlatformAuditTx(tx, {
    action: "password_reset",
    tenantId: context.tenantId,
    login: current.login,
  });
  return { temporaryPassword };
}
