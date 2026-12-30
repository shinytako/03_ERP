import { recordPlatformAuditAsMigrator } from "../audit/platform.ts";
import { hashPassword, generateTemporaryPassword } from "../auth/password.ts";
import { migratorSql } from "../db/client.ts";
import { uuidv7 } from "../ids.ts";
import { isValidRfc, normalizeLogin, normalizeRfc } from "../identity/normalize.ts";
import { MODULE_KEYS, SEED_ROLES, seedPermissionsForRole } from "./seed.ts";

export type CreateTenantInput = {
  rfc: string;
  legalName: string;
  adminLogin: string;
  adminName: string;
  tradeName?: string;
  address?: string;
  branchCode?: string;
  branchName?: string;
};

export type CreateTenantResult = {
  tenantId: string;
  adminUserId: string;
  branchId: string;
  temporaryPassword: string;
};

export async function createTenantWithAdmin(
  input: CreateTenantInput,
): Promise<CreateTenantResult> {
  const rfc = normalizeRfc(input.rfc);
  const login = normalizeLogin(input.adminLogin);
  if (!isValidRfc(rfc)) {
    throw new Error("El RFC no es válido.");
  }
  if (!login) {
    throw new Error("El usuario administrador es obligatorio.");
  }
  if (!input.legalName.trim() || !input.adminName.trim()) {
    throw new Error("La razón social y el nombre del administrador son obligatorios.");
  }

  const branchCode = (input.branchCode ?? "MATRIZ").trim().toUpperCase();
  const branchName = (input.branchName ?? "Matriz").trim();
  const tenantId = uuidv7();
  const adminUserId = uuidv7();
  const branchId = uuidv7();
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const expires = new Date(Date.now() + 72 * 60 * 60 * 1000);
  const sql = migratorSql();

  await sql.begin(async (tx) => {
    await tx`
      insert into tenants (id, rfc, legal_name, trade_name, address, status, created_by, created_at, updated_at, updated_by)
      values (${tenantId}::uuid, ${rfc}, ${input.legalName.trim()}, ${input.tradeName ?? null}, ${input.address ?? null}, 'activa', null, now(), now(), null)
    `;
    await tx`
      insert into users (id, tenant_id, login, display_name, status, must_change_password, created_by, created_at, updated_by, updated_at)
      values (${adminUserId}::uuid, ${tenantId}::uuid, ${login}, ${input.adminName.trim()}, 'activo', true, null, now(), null, now())
    `;
    await tx`
      insert into user_credentials (user_id, tenant_id, password_hash, temporary_expires_at, created_by, created_at, updated_by, updated_at)
      values (${adminUserId}::uuid, ${tenantId}::uuid, ${passwordHash}, ${expires.toISOString()}::timestamptz, null, now(), null, now())
    `;
    await tx`
      insert into branches (id, tenant_id, code, name, status, created_by, created_at, updated_by, updated_at)
      values (${branchId}::uuid, ${tenantId}::uuid, ${branchCode}, ${branchName}, 'activa', ${adminUserId}::uuid, now(), ${adminUserId}::uuid, now())
    `;
    await tx`
      insert into user_branches (tenant_id, user_id, branch_id, created_by, created_at)
      values (${tenantId}::uuid, ${adminUserId}::uuid, ${branchId}::uuid, ${adminUserId}::uuid, now())
    `;
    await tx`
      insert into tenant_settings (tenant_id, currency_code, exchange_rate, locale, timezone, costing_policy, created_by, created_at, updated_by, updated_at)
      values (${tenantId}::uuid, 'MXN', 1.000000, 'es-MX', 'America/Mexico_City', null, ${adminUserId}::uuid, now(), null, now())
    `;

    for (const moduleKey of MODULE_KEYS) {
      await tx`
        insert into tenant_modules (tenant_id, module_key, status, created_by, created_at, updated_by, updated_at)
        values (
          ${tenantId}::uuid,
          ${moduleKey},
          ${moduleKey === "core" ? "activo" : "inactivo"},
          ${adminUserId}::uuid,
          now(),
          ${adminUserId}::uuid,
          now()
        )
      `;
    }

    let adminRoleId = "";
    for (const role of SEED_ROLES) {
      const roleId = uuidv7();
      if (role.code === "company_admin") {
        adminRoleId = roleId;
      }
      await tx`
        insert into roles (id, tenant_id, code, name, is_seed, status, created_by, created_at, updated_by, updated_at)
        values (${roleId}::uuid, ${tenantId}::uuid, ${role.code}, ${role.name}, true, 'activo', ${adminUserId}::uuid, now(), ${adminUserId}::uuid, now())
      `;
      const permissions = seedPermissionsForRole(role.code);
      for (const permission of permissions) {
        await tx`
          insert into role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
          values (${tenantId}::uuid, ${roleId}::uuid, ${permission}, ${adminUserId}::uuid, now())
        `;
      }
    }

    await tx`
      insert into user_roles (tenant_id, user_id, role_id, created_by, created_at)
      values (${tenantId}::uuid, ${adminUserId}::uuid, ${adminRoleId}::uuid, ${adminUserId}::uuid, now())
    `;
  });

  await recordPlatformAuditAsMigrator({
    action: "tenant_created",
    tenantId,
    login,
    metadata: { rfc },
  });
  await recordPlatformAuditAsMigrator({
    action: "account_created",
    tenantId,
    login,
  });

  return { tenantId, adminUserId, branchId, temporaryPassword };
}
