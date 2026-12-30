import { recordPlatformAuditAsMigrator } from "../audit/platform.ts";
import { generateTemporaryPassword, hashPassword } from "../auth/password.ts";
import { destroyUserSessions } from "../auth/session.ts";
import { createTenantWithAdmin } from "../bootstrap/create-tenant.ts";
import { migratorSql } from "../db/client.ts";
import { isUniqueViolation } from "../db/unique.ts";
import { isValidRfc, normalizeLogin, normalizeRfc } from "../identity/normalize.ts";

export class PlatformError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformError";
  }
}

type TenantRow = {
  id: string;
  rfc: string;
  status: string;
};

function requireReason(reason: string | undefined): string {
  const trimmed = reason?.trim() ?? "";
  if (!trimmed) {
    throw new PlatformError("El motivo es obligatorio.");
  }
  return trimmed;
}

function requireRfc(rfc: string | undefined, label: string): string {
  if (!rfc) {
    throw new PlatformError(`Falta ${label}.`);
  }
  const normalized = normalizeRfc(rfc);
  if (!isValidRfc(normalized)) {
    throw new PlatformError("El RFC no es válido.");
  }
  return normalized;
}

async function tenantByRfc(rfc: string): Promise<TenantRow> {
  const sql = migratorSql();
  const rows = await sql<TenantRow[]>`
    select id, rfc, status from tenants where rfc = ${rfc}
  `;
  const row = rows[0];
  if (!row) {
    throw new PlatformError("No existe una empresa con ese RFC.");
  }
  return row;
}

async function listTenantUserIds(tenantId: string): Promise<string[]> {
  const sql = migratorSql();
  const rows = await sql<{ id: string }[]>`
    select id from users where tenant_id = ${tenantId}::uuid
  `;
  return rows.map((row) => row.id);
}

async function invalidateTenantSessions(tenantId: string): Promise<void> {
  const userIds = await listTenantUserIds(tenantId);
  for (const userId of userIds) {
    await destroyUserSessions(userId);
  }
}

export async function platformCreateTenant(input: {
  rfc: string;
  legalName: string;
  adminLogin: string;
  adminName: string;
  tradeName?: string;
  address?: string;
}): Promise<{
  tenantId: string;
  rfc: string;
  login: string;
  temporaryPassword: string;
}> {
  const rfc = requireRfc(input.rfc, "el RFC");
  const login = normalizeLogin(input.adminLogin);
  if (!login) {
    throw new PlatformError("El usuario administrador es obligatorio.");
  }
  if (!input.legalName.trim() || !input.adminName.trim()) {
    throw new PlatformError("La razón social y el nombre del administrador son obligatorios.");
  }

  const sql = migratorSql();
  const existing = await sql<{ id: string }[]>`
    select id from tenants where rfc = ${rfc}
  `;
  if (existing[0]) {
    throw new PlatformError("Ya existe una empresa con ese RFC.");
  }

  try {
    const created = await createTenantWithAdmin({
      rfc,
      legalName: input.legalName,
      adminLogin: login,
      adminName: input.adminName,
      tradeName: input.tradeName,
      address: input.address,
    });
    return {
      tenantId: created.tenantId,
      rfc,
      login,
      temporaryPassword: created.temporaryPassword,
    };
  } catch (error) {
    if (isUniqueViolation(error, "tenants_rfc_uidx")) {
      throw new PlatformError("Ya existe una empresa con ese RFC.");
    }
    throw error;
  }
}

export async function platformCorrectRfc(input: {
  rfcActual: string;
  rfcNuevo: string;
  reason: string;
}): Promise<{ tenantId: string; rfc: string }> {
  const rfcActual = requireRfc(input.rfcActual, "el RFC actual");
  const rfcNuevo = requireRfc(input.rfcNuevo, "el RFC nuevo");
  const reason = requireReason(input.reason);
  if (rfcActual === rfcNuevo) {
    throw new PlatformError("El RFC nuevo debe ser distinto del actual.");
  }

  const tenant = await tenantByRfc(rfcActual);
  const sql = migratorSql();
  const taken = await sql<{ id: string }[]>`
    select id from tenants where rfc = ${rfcNuevo}
  `;
  if (taken[0]) {
    throw new PlatformError("Ya existe una empresa con ese RFC.");
  }

  try {
    await sql`
      update tenants
      set rfc = ${rfcNuevo},
          updated_at = now()
      where id = ${tenant.id}::uuid
    `;
  } catch (error) {
    if (isUniqueViolation(error, "tenants_rfc_uidx")) {
      throw new PlatformError("Ya existe una empresa con ese RFC.");
    }
    throw error;
  }

  await recordPlatformAuditAsMigrator({
    action: "tenant_rfc_corrected",
    tenantId: tenant.id,
    reason,
    metadata: { rfcAnterior: rfcActual, rfcNuevo },
  });

  return { tenantId: tenant.id, rfc: rfcNuevo };
}

export async function platformSuspendTenant(input: {
  rfc: string;
  reason: string;
}): Promise<{ tenantId: string }> {
  const rfc = requireRfc(input.rfc, "el RFC");
  const reason = requireReason(input.reason);
  const tenant = await tenantByRfc(rfc);
  if (tenant.status === "suspendida") {
    throw new PlatformError("La empresa ya está suspendida.");
  }

  const sql = migratorSql();
  await sql`
    update tenants
    set status = 'suspendida',
        updated_at = now()
    where id = ${tenant.id}::uuid
  `;
  await invalidateTenantSessions(tenant.id);
  await recordPlatformAuditAsMigrator({
    action: "tenant_suspended",
    tenantId: tenant.id,
    reason,
    metadata: { rfc },
  });
  return { tenantId: tenant.id };
}

export async function platformReactivateTenant(input: {
  rfc: string;
  reason: string;
}): Promise<{ tenantId: string }> {
  const rfc = requireRfc(input.rfc, "el RFC");
  const reason = requireReason(input.reason);
  const tenant = await tenantByRfc(rfc);
  if (tenant.status === "activa") {
    throw new PlatformError("La empresa ya está activa.");
  }

  const sql = migratorSql();
  await sql`
    update tenants
    set status = 'activa',
        updated_at = now()
    where id = ${tenant.id}::uuid
  `;
  await recordPlatformAuditAsMigrator({
    action: "tenant_reactivated",
    tenantId: tenant.id,
    reason,
    metadata: { rfc },
  });
  return { tenantId: tenant.id };
}

export async function platformRescueAdmin(input: {
  rfc: string;
  login: string;
  reason: string;
}): Promise<{ tenantId: string; login: string; temporaryPassword: string }> {
  const rfc = requireRfc(input.rfc, "el RFC");
  const login = normalizeLogin(input.login);
  const reason = requireReason(input.reason);
  if (!login) {
    throw new PlatformError("El usuario es obligatorio.");
  }

  const tenant = await tenantByRfc(rfc);
  const sql = migratorSql();
  const users = await sql<{ id: string; login: string }[]>`
    select id, login from users
    where tenant_id = ${tenant.id}::uuid and login = ${login}
  `;
  const user = users[0];
  if (!user) {
    throw new PlatformError("Esa cuenta no es administrador de esta empresa.");
  }

  const adminRole = await sql<{ ok: number }[]>`
    select 1 as ok
    from user_roles ur
    join roles r on r.id = ur.role_id
    where ur.tenant_id = ${tenant.id}::uuid
      and ur.user_id = ${user.id}::uuid
      and r.tenant_id = ${tenant.id}::uuid
      and r.code = 'company_admin'
      and r.status = 'activo'
    limit 1
  `;
  if (!adminRole[0]) {
    throw new PlatformError("Esa cuenta no es administrador de esta empresa.");
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const expires = new Date(Date.now() + 72 * 60 * 60 * 1000);

  await sql.begin(async (tx) => {
    await tx`select set_config('app.user_id', ${user.id}, true)`;
    await tx`select set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx`
      select auth_reset_credential(
        ${user.id}::uuid,
        ${passwordHash},
        ${expires.toISOString()}::timestamptz
      )
    `;
    await tx`
      update users
      set must_change_password = true,
          updated_at = now()
      where id = ${user.id}::uuid
        and tenant_id = ${tenant.id}::uuid
    `;
  });

  await destroyUserSessions(user.id);
  await recordPlatformAuditAsMigrator({
    action: "admin_password_rescued",
    tenantId: tenant.id,
    login,
    reason,
  });

  return { tenantId: tenant.id, login, temporaryPassword };
}

export async function readPlatformAuditLogs(input: {
  tenantId?: string;
  action?: string;
  limit?: number;
}): Promise<
  Array<{
    id: string;
    action: string;
    tenantId: string | null;
    login: string | null;
    reason: string | null;
    metadata: unknown;
    createdAt: Date;
  }>
> {
  const sql = migratorSql();
  const limit = input.limit ?? 50;
  const rows = input.tenantId
    ? await sql<
        {
          id: string;
          action: string;
          tenant_id: string | null;
          login: string | null;
          reason: string | null;
          metadata: unknown;
          created_at: Date;
        }[]
      >`
        select id, action, tenant_id, login, reason, metadata, created_at
        from platform_audit_logs
        where tenant_id = ${input.tenantId}::uuid
          and (${input.action ?? null}::text is null or action = ${input.action ?? null})
        order by created_at desc
        limit ${limit}
      `
    : await sql<
        {
          id: string;
          action: string;
          tenant_id: string | null;
          login: string | null;
          reason: string | null;
          metadata: unknown;
          created_at: Date;
        }[]
      >`
        select id, action, tenant_id, login, reason, metadata, created_at
        from platform_audit_logs
        where (${input.action ?? null}::text is null or action = ${input.action ?? null})
        order by created_at desc
        limit ${limit}
      `;

  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    tenantId: row.tenant_id,
    login: row.login,
    reason: row.reason,
    metadata: row.metadata,
    createdAt: row.created_at,
  }));
}
