import { sql } from "drizzle-orm";
import { AppError } from "../http/errors.ts";
import { appDb } from "./client.ts";

export type TenantContext = {
  requestId: string;
  userId: string;
  tenantId: string;
  branchId?: string;
  permission: string;
};

export type TenantTx = Parameters<
  Parameters<ReturnType<typeof appDb>["transaction"]>[0]
>[0];

export type RunOptions = {
  allowPasswordChangePending?: boolean;
  requireBranch?: boolean;
};

export async function applyTenantGuards(
  tx: TenantTx,
  context: TenantContext,
  permission: string,
  options: RunOptions = {},
): Promise<void> {
  if (!permission) {
    throw new AppError(500, "internal", "Falta el permiso de la acción.");
  }
  if (permission !== context.permission) {
    throw new AppError(403, "forbidden", "No tienes permiso.");
  }

  await tx.execute(sql`select set_config('app.user_id', ${context.userId}, true)`);
  await tx.execute(sql`select set_config('app.tenant_id', ${context.tenantId}, true)`);
  if (context.branchId) {
    await tx.execute(sql`select set_config('app.branch_id', ${context.branchId}, true)`);
  }

  const users = await tx.execute<{
    status: string;
    must_change_password: boolean;
  }>(sql`select status, must_change_password from users where id = ${context.userId}::uuid`);
  const user = users[0];
  if (!user) {
    throw new AppError(403, "forbidden", "No tienes permiso.");
  }
  if (user.status !== "activo") {
    throw new AppError(403, "forbidden", "La cuenta está bloqueada.");
  }
  if (user.must_change_password && !options.allowPasswordChangePending) {
    throw new AppError(
      403,
      "password_change_required",
      "Debes cambiar la contraseña temporal.",
    );
  }

  const tenants = await tx.execute<{ status: string }>(
    sql`select status from tenants where id = ${context.tenantId}::uuid`,
  );
  const tenant = tenants[0];
  if (!tenant || tenant.status !== "activa") {
    throw new AppError(403, "forbidden", "No tienes permiso.");
  }

  if (options.requireBranch) {
    if (!context.branchId) {
      throw new AppError(400, "bad_request", "Falta la sucursal.");
    }
    const branches = await tx.execute<{ id: string }>(sql`
      select b.id
      from branches b
      join user_branches ub on ub.branch_id = b.id
      where b.id = ${context.branchId}::uuid
        and b.tenant_id = ${context.tenantId}::uuid
        and ub.user_id = ${context.userId}::uuid
        and b.status = 'activa'
    `);
    if (!branches[0]) {
      throw new AppError(403, "forbidden", "No tienes permiso.");
    }
  }

  const granted = await tx.execute<{ ok: number }>(sql`
    select 1 as ok
    from user_roles ur
    join roles r on r.id = ur.role_id
    join role_permissions rp on rp.role_id = r.id
    where ur.user_id = ${context.userId}::uuid
      and ur.tenant_id = ${context.tenantId}::uuid
      and r.status = 'activo'
      and rp.permission_code = ${permission}
    limit 1
  `);
  if (!granted[0]) {
    throw new AppError(403, "forbidden", "No tienes permiso.");
  }

  const modules = await tx.execute<{ status: string }>(sql`
    select status from tenant_modules
    where tenant_id = ${context.tenantId}::uuid and module_key = 'core'
  `);
  if (modules[0]?.status !== "activo") {
    throw new AppError(403, "forbidden", "No tienes permiso.");
  }

  const moduleKey = permission.split(".")[0] ?? "core";
  if (moduleKey !== "core") {
    const active = await tx.execute<{ status: string }>(sql`
      select status from tenant_modules
      where tenant_id = ${context.tenantId}::uuid and module_key = ${moduleKey}
    `);
    if (active[0]?.status !== "activo") {
      throw new AppError(403, "forbidden", "Ese módulo no está activo.");
    }
  }
}

export async function runInTenantTx<T>(
  context: TenantContext,
  permission: string,
  fn: (tx: TenantTx, context: TenantContext) => Promise<T>,
  options: RunOptions = {},
): Promise<T> {
  return appDb().transaction(async (tx) => {
    await applyTenantGuards(tx, context, permission, options);
    return fn(tx, context);
  });
}
