import { sql } from "drizzle-orm";
import { runInTenantTx, type TenantContext, type TenantTx } from "../db/tx.ts";
import { saveSession, type SessionRecord } from "../auth/session.ts";

export type ShellSession = {
  user: {
    id: string;
    login: string;
    displayName: string;
    status: string;
    mustChangePassword: boolean;
  };
  tenant: {
    id: string;
    rfc: string;
    legalName: string;
    tradeName: string | null;
    address: string | null;
    status: string;
  };
  branchId: string | null;
  branches: Array<{ id: string; code: string; name: string; status: string }>;
  permissions: string[];
  modules: Array<{ moduleKey: string; status: string }>;
  mustChangePassword: boolean;
  csrfToken: string;
};

export async function readShellSession(input: {
  context: TenantContext;
  sessionId: string;
  session: SessionRecord;
}): Promise<ShellSession> {
  return runInTenantTx(input.context, "core.session.use", async (tx) => {
    const payload = await loadShell(tx, input.context.userId, input.context.tenantId);
    let branchId = input.session.branchId;
    if (!branchId || !payload.branches.some((branch) => branch.id === branchId)) {
      branchId = payload.branches[0]?.id ?? null;
      input.session.branchId = branchId;
      await saveSession(input.sessionId, input.session);
    }
    return {
      ...payload,
      branchId,
      csrfToken: input.session.csrfToken,
    };
  });
}

async function loadShell(
  tx: TenantTx,
  userId: string,
  tenantId: string,
): Promise<Omit<ShellSession, "branchId" | "csrfToken">> {
  const users = await tx.execute<{
    id: string;
    login: string;
    display_name: string;
    status: string;
    must_change_password: boolean;
  }>(sql`select id, login, display_name, status, must_change_password from users where id = ${userId}::uuid`);
  const tenants = await tx.execute<{
    id: string;
    rfc: string;
    legal_name: string;
    trade_name: string | null;
    address: string | null;
    status: string;
  }>(sql`select id, rfc, legal_name, trade_name, address, status from tenants where id = ${tenantId}::uuid`);
  const branches = await tx.execute<{
    id: string;
    code: string;
    name: string;
    status: string;
  }>(sql`
    select b.id, b.code, b.name, b.status
    from branches b
    join user_branches ub on ub.branch_id = b.id
    where ub.user_id = ${userId}::uuid
    order by b.code
  `);
  const permissions = await tx.execute<{ permission_code: string }>(sql`
    select distinct rp.permission_code
    from user_roles ur
    join roles r on r.id = ur.role_id
    join role_permissions rp on rp.role_id = r.id
    where ur.user_id = ${userId}::uuid and r.status = 'activo'
  `);
  const modules = await tx.execute<{ module_key: string; status: string }>(sql`
    select module_key, status from tenant_modules where tenant_id = ${tenantId}::uuid order by module_key
  `);

  const user = users[0];
  const tenant = tenants[0];
  if (!user || !tenant) {
    throw new Error("No se encontró la sesión de empresa.");
  }

  return {
    user: {
      id: user.id,
      login: user.login,
      displayName: user.display_name,
      status: user.status,
      mustChangePassword: user.must_change_password,
    },
    tenant: {
      id: tenant.id,
      rfc: tenant.rfc,
      legalName: tenant.legal_name,
      tradeName: tenant.trade_name,
      address: tenant.address,
      status: tenant.status,
    },
    branches: branches.map((branch) => ({
      id: branch.id,
      code: branch.code,
      name: branch.name,
      status: branch.status,
    })),
    permissions: permissions.map((row) => row.permission_code),
    modules: modules.map((row) => ({ moduleKey: row.module_key, status: row.status })),
    mustChangePassword: user.must_change_password,
  };
}
