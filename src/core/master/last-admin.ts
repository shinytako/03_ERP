import { sql } from "drizzle-orm";
import type { TenantTx } from "../db/tx.ts";
import { AppError } from "../http/errors.ts";

export async function assertCompanyHasAdmin(tx: TenantTx, tenantId: string): Promise<void> {
  const rows = await tx.execute<{ count: string }>(sql`
    select count(*)::text as count
    from users u
    where u.tenant_id = ${tenantId}::uuid
      and u.status = 'activo'
      and exists (
        select 1
        from user_roles ur
        join roles r on r.id = ur.role_id
        where ur.user_id = u.id
          and ur.tenant_id = u.tenant_id
          and r.code = 'company_admin'
          and r.status = 'activo'
      )
      and exists (
        select 1
        from user_roles ur
        join roles r on r.id = ur.role_id
        join role_permissions rp on rp.role_id = r.id
        where ur.user_id = u.id
          and ur.tenant_id = u.tenant_id
          and r.status = 'activo'
          and rp.permission_code = 'core.users.manage'
      )
      and exists (
        select 1
        from user_roles ur
        join roles r on r.id = ur.role_id
        join role_permissions rp on rp.role_id = r.id
        where ur.user_id = u.id
          and ur.tenant_id = u.tenant_id
          and r.status = 'activo'
          and rp.permission_code = 'core.roles.manage'
      )
  `);
  if (Number(rows[0]?.count ?? "0") < 1) {
    throw new AppError(
      409,
      "conflict",
      "La empresa debe conservar un administrador activo con permiso para cuentas y roles.",
    );
  }
}
