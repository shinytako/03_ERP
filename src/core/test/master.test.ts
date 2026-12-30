import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as auditGet } from "../../app/api/t/[tenantId]/audit-logs/route.ts";
import { GET as branchListGet, POST as branchCreatePost } from "../../app/api/t/[tenantId]/branches/route.ts";
import { PUT as branchUsersPut } from "../../app/api/t/[tenantId]/branches/[id]/users/route.ts";
import { GET as companyGet, PATCH as companyPatch } from "../../app/api/t/[tenantId]/company/route.ts";
import { PATCH as modulesPatch } from "../../app/api/t/[tenantId]/modules/route.ts";
import { PATCH as rolePatch } from "../../app/api/t/[tenantId]/roles/[id]/route.ts";
import { GET as rolesGet } from "../../app/api/t/[tenantId]/roles/route.ts";
import { POST as userBlockPost } from "../../app/api/t/[tenantId]/users/[id]/block/route.ts";
import { PATCH as userPatch } from "../../app/api/t/[tenantId]/users/[id]/route.ts";
import { POST as userResetPost } from "../../app/api/t/[tenantId]/users/[id]/reset-password/route.ts";
import { POST as userCreatePost } from "../../app/api/t/[tenantId]/users/route.ts";
import { POST as loginPost } from "../../app/api/login/route.ts";
import { POST as passwordPost } from "../../app/api/t/[tenantId]/password/change/route.ts";
import { issueLoginCsrfToken } from "../auth/csrf.ts";
import { closeValkey } from "../auth/valkey.ts";
import { createTenantWithAdmin } from "../bootstrap/create-tenant.ts";
import { MODULE_KEYS } from "../bootstrap/seed.ts";
import { closeDb } from "../db/client.ts";
import { BuiltModules } from "../master/built-modules.ts";
import { appSql, migratorSql } from "./db.ts";
import { testRfc } from "./rfc.ts";

const origin = "https://localhost";

function rfcOf(prefix: string): string {
  return testRfc(prefix);
}

type ReadySession = {
  tenantId: string;
  userId: string;
  branchId: string;
  sessionId: string;
  csrfToken: string;
  rfc: string;
};

async function loginAndMaybeChange(input: {
  rfc: string;
  login: string;
  password: string;
  tenantId: string;
  changeTo?: string;
}): Promise<{ sessionId: string; csrfToken: string; mustChangePassword: boolean }> {
  const csrf = issueLoginCsrfToken();
  const loginResponse = await loginPost(
    new Request("https://localhost/api/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: `__Host-erp_login_csrf=${csrf}`,
        "x-real-ip": "10.10.10.20",
      },
      body: JSON.stringify({
        rfc: input.rfc,
        login: input.login,
        password: input.password,
        csrf,
      }),
    }),
  );
  expect(loginResponse.status).toBe(200);
  const loginBody = (await loginResponse.json()) as {
    csrfToken: string;
    mustChangePassword: boolean;
  };
  const sessionCookie = loginResponse.headers
    .getSetCookie()
    .find((value) => value.startsWith("__Host-erp_session="));
  const sessionId = sessionCookie?.split(";")[0]?.split("=")[1] ?? "";
  if (!input.changeTo) {
    return {
      sessionId,
      csrfToken: loginBody.csrfToken,
      mustChangePassword: loginBody.mustChangePassword,
    };
  }
  const changed = await passwordPost(
    new Request(`https://localhost/api/t/${input.tenantId}/password/change`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: `__Host-erp_session=${sessionId}`,
        "x-csrf-token": loginBody.csrfToken,
      },
      body: JSON.stringify({
        current: input.password,
        next: input.changeTo,
        confirm: input.changeTo,
      }),
    }),
    { params: Promise.resolve({ tenantId: input.tenantId }) },
  );
  expect(changed.status).toBe(200);
  const changedBody = (await changed.json()) as { csrfToken: string };
  return { sessionId, csrfToken: changedBody.csrfToken, mustChangePassword: false };
}

async function createReadyAdmin(prefix: string, login: string): Promise<ReadySession> {
  const rfc = rfcOf(prefix);
  const created = await createTenantWithAdmin({
    rfc,
    legalName: `Empresa ${prefix}`,
    adminLogin: login,
    adminName: `Admin ${prefix}`,
  });
  const session = await loginAndMaybeChange({
    rfc,
    login,
    password: created.temporaryPassword,
    tenantId: created.tenantId,
    changeTo: "nueva-clave-12",
  });
  return {
    tenantId: created.tenantId,
    userId: created.adminUserId,
    branchId: created.branchId,
    sessionId: session.sessionId,
    csrfToken: session.csrfToken,
    rfc,
  };
}

function authHeaders(session: ReadySession, extra?: Record<string, string>): HeadersInit {
  return {
    "content-type": "application/json",
    origin,
    cookie: `__Host-erp_session=${session.sessionId}`,
    "x-csrf-token": session.csrfToken,
    ...extra,
  };
}

describe("módulo maestro", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  let adminA: ReadySession;
  let adminB: ReadySession;
  let capturaRoleId = "";
  let adminRoleId = "";

  beforeAll(async () => {
    adminA = await createReadyAdmin("MMA", "adminmma");
    adminB = await createReadyAdmin("MMB", "adminmmb");
    const roles = await sqlMigrator<{ id: string; code: string }[]>`
      select id, code from roles where tenant_id = ${adminA.tenantId}::uuid
    `;
    capturaRoleId = roles.find((row) => row.code === "captura")?.id ?? "";
    adminRoleId = roles.find((row) => row.code === "company_admin")?.id ?? "";
  });

  afterAll(async () => {
    await sqlApp.end({ timeout: 5 });
    await sqlMigrator.end({ timeout: 5 });
    await closeDb();
    await closeValkey();
  });

  it("el administrador edita empresa, crea y asigna sucursal, da de alta una cuenta y consulta bitácora", async () => {
    const patched = await companyPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/company`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          legalName: "Empresa MMA Editada",
          tradeName: "MMA",
          street: "Calle 1",
          exteriorNumber: "100",
          interiorNumber: "2",
          neighborhood: "Centro",
          municipality: "Monterrey",
          state: "Nuevo León",
          country: "México",
          postalCode: "64000",
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(patched.status).toBe(200);
    const company = (await patched.json()) as {
      legalName: string;
      rfc: string;
      street: string | null;
      exteriorNumber: string | null;
      interiorNumber: string | null;
      neighborhood: string | null;
      municipality: string | null;
      state: string | null;
      country: string | null;
      postalCode: string | null;
    };
    expect(company.legalName).toBe("Empresa MMA Editada");
    expect(company.street).toBe("Calle 1");
    expect(company.exteriorNumber).toBe("100");
    expect(company.interiorNumber).toBe("2");
    expect(company.neighborhood).toBe("Centro");
    expect(company.municipality).toBe("Monterrey");
    expect(company.state).toBe("Nuevo León");
    expect(company.country).toBe("México");
    expect(company.postalCode).toBe("64000");

    const createdBranch = await branchCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/branches`, {
        method: "POST",
        headers: authHeaders(adminA, { "x-branch-id": adminA.branchId }),
        body: JSON.stringify({ code: "NORTE", name: "Norte" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(createdBranch.status).toBe(200);
    const branch = (await createdBranch.json()) as { id: string };

    const assigned = await branchUsersPut(
      new Request(`https://localhost/api/t/${adminA.tenantId}/branches/${branch.id}/users`, {
        method: "PUT",
        headers: authHeaders(adminA, { "x-branch-id": adminA.branchId }),
        body: JSON.stringify({ userIds: [adminA.userId] }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: branch.id }) },
    );
    expect(assigned.status).toBe(200);

    const createdUser = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          login: "captura1",
          displayName: "Captura Uno",
          roleIds: [capturaRoleId],
          branchIds: [adminA.branchId],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(createdUser.status).toBe(200);
    const createdBody = (await createdUser.json()) as {
      user: { id: string; mustChangePassword: boolean };
      temporaryPassword: string;
    };
    expect(createdBody.temporaryPassword.length).toBeGreaterThanOrEqual(12);
    expect(createdBody.user.mustChangePassword).toBe(true);

    const audit = await auditGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/audit-logs?entity=tenant`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(audit.status).toBe(200);
    const auditBody = (await audit.json()) as { items: Array<{ action: string }> };
    expect(auditBody.items.some((item) => item.action === "company.updated")).toBe(true);
  });

  it("un PATCH de empresa con RFC distinto se rechaza", async () => {
    const response = await companyPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/company`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          legalName: "Empresa MMA Editada",
          rfc: "XAXX010101000",
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(response.status).toBe(400);
    const current = await companyGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/company`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const body = (await current.json()) as { rfc: string };
    expect(body.rfc).toBe(adminA.rfc.toUpperCase());
  });

  it("el alta muestra la temporal una sola vez y esa cuenta no opera hasta cambiarla", async () => {
    const createdUser = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          login: "temporal1",
          displayName: "Temporal Uno",
          roleIds: [capturaRoleId],
          branchIds: [adminA.branchId],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const createdBody = (await createdUser.json()) as {
      user: { id: string };
      temporaryPassword: string;
    };
    const session = await loginAndMaybeChange({
      rfc: adminA.rfc,
      login: "temporal1",
      password: createdBody.temporaryPassword,
      tenantId: adminA.tenantId,
    });
    expect(session.mustChangePassword).toBe(true);
    const blocked = await companyGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/company`, {
        headers: { cookie: `__Host-erp_session=${session.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(blocked.status).toBe(403);
    const blockedBody = (await blocked.json()) as { error: { code: string } };
    expect(blockedBody.error.code).toBe("password_change_required");
  });

  it("un login duplicado en la misma empresa se rechaza", async () => {
    const response = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          login: "AdminMMA",
          displayName: "Duplicado",
          roleIds: [capturaRoleId],
          branchIds: [adminA.branchId],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(response.status).toBe(409);
  });

  it("el último administrador no puede bloquearse ni perder el rol o los permisos de cuentas y roles", async () => {
    const blocked = await userBlockPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users/${adminA.userId}/block`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ reason: "prueba" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: adminA.userId }) },
    );
    expect(blocked.status).toBe(409);

    const loseRole = await userPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users/${adminA.userId}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ roleIds: [capturaRoleId] }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: adminA.userId }) },
    );
    expect(loseRole.status).toBe(409);

    const losePerms = await rolePatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/roles/${adminRoleId}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          permissionCodes: ["core.session.use", "core.company.configure"],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: adminRoleId }) },
    );
    expect(losePerms.status).toBe(409);
  });

  it("restablecer contraseña sin core.users.reset_password queda bloqueado", async () => {
    const createdUser = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          login: "gestor1",
          displayName: "Gestor Uno",
          roleIds: [capturaRoleId],
          branchIds: [adminA.branchId],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const createdBody = (await createdUser.json()) as {
      user: { id: string };
      temporaryPassword: string;
    };
    await sqlMigrator`
      insert into role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
      values (${adminA.tenantId}::uuid, ${capturaRoleId}::uuid, 'core.users.manage', ${adminA.userId}::uuid, now())
      on conflict do nothing
    `;
    const session = await loginAndMaybeChange({
      rfc: adminA.rfc,
      login: "gestor1",
      password: createdBody.temporaryPassword,
      tenantId: adminA.tenantId,
      changeTo: "nueva-clave-12",
    });
    const reset = await userResetPost(
      new Request(
        `https://localhost/api/t/${adminA.tenantId}/users/${createdBody.user.id}/reset-password`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin,
            cookie: `__Host-erp_session=${session.sessionId}`,
            "x-csrf-token": session.csrfToken,
          },
          body: "{}",
        },
      ),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: createdBody.user.id }) },
    );
    expect(reset.status).toBe(403);
    await sqlMigrator`
      delete from role_permissions
      where tenant_id = ${adminA.tenantId}::uuid
        and role_id = ${capturaRoleId}::uuid
        and permission_code = 'core.users.manage'
    `;
  });

  it("activar un módulo no construido y desactivar core se rechazan", async () => {
    // Todos los módulos declarados están construidos: se simula que `manufacturing` no lo está.
    const isBuilt = BuiltModules.has.bind(BuiltModules);
    const spy = vi
      .spyOn(BuiltModules, "has")
      .mockImplementation((moduleKey) => moduleKey !== "manufacturing" && isBuilt(moduleKey));
    try {
      const activate = await modulesPatch(
        new Request(`https://localhost/api/t/${adminA.tenantId}/modules`, {
          method: "PATCH",
          headers: authHeaders(adminA),
          body: JSON.stringify({ moduleKey: "manufacturing", status: "activo" }),
        }),
        { params: Promise.resolve({ tenantId: adminA.tenantId }) },
      );
      expect(activate.status).toBe(409);
      const body = (await activate.json()) as { error: { message: string } };
      expect(body.error.message).toBe("Ese módulo todavía no está construido.");
      const rows = await sqlMigrator<{ status: string }[]>`
        select status from tenant_modules
        where tenant_id = ${adminA.tenantId}::uuid and module_key = 'manufacturing'
      `;
      expect(rows[0]?.status).toBe("inactivo");
    } finally {
      spy.mockRestore();
    }

    const deactivate = await modulesPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/modules`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ moduleKey: "core", status: "inactivo" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(deactivate.status).toBe(409);
  });

  it("cada módulo declarado está construido y una llave desconocida no", () => {
    for (const moduleKey of MODULE_KEYS) {
      expect([moduleKey, BuiltModules.has(moduleKey)]).toEqual([moduleKey, true]);
    }
    expect(BuiltModules.has("desconocido")).toBe(false);
  });

  it("la bitácora exige core.audit.read y erp_app no puede mutarla", async () => {
    const createdUser = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          login: "lectura1",
          displayName: "Lectura Uno",
          roleIds: [capturaRoleId],
          branchIds: [adminA.branchId],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const createdBody = (await createdUser.json()) as { temporaryPassword: string };
    const session = await loginAndMaybeChange({
      rfc: adminA.rfc,
      login: "lectura1",
      password: createdBody.temporaryPassword,
      tenantId: adminA.tenantId,
      changeTo: "nueva-clave-12",
    });
    const denied = await auditGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/audit-logs`, {
        headers: { cookie: `__Host-erp_session=${session.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(denied.status).toBe(403);

    const allowed = await auditGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/audit-logs`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(allowed.status).toBe(200);

    await expect(sqlApp`update audit_logs set action = 'x'`).rejects.toThrow();
    await expect(sqlApp`delete from audit_logs`).rejects.toThrow();
    await expect(sqlApp`truncate audit_logs`).rejects.toThrow();
  });

  it("sin permiso, otra empresa, otra pestaña y sucursal no asignada quedan bloqueados", async () => {
    const createdUser = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          login: "captura2",
          displayName: "Captura Dos",
          roleIds: [capturaRoleId],
          branchIds: [adminA.branchId],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const createdBody = (await createdUser.json()) as { temporaryPassword: string };
    const session = await loginAndMaybeChange({
      rfc: adminA.rfc,
      login: "captura2",
      password: createdBody.temporaryPassword,
      tenantId: adminA.tenantId,
      changeTo: "nueva-clave-12",
    });

    const noPerm = await companyGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/company`, {
        headers: { cookie: `__Host-erp_session=${session.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(noPerm.status).toBe(403);

    const otherTenant = await companyGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/company`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId }) },
    );
    expect(otherTenant.status).toBe(403);

    const otherTab = await companyGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/company`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId }) },
    );
    expect(otherTab.status).toBe(403);

    const missingBranch = await branchListGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/branches`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(missingBranch.status).toBe(400);

    const foreignBranch = await branchListGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/branches`, {
        headers: {
          cookie: `__Host-erp_session=${adminA.sessionId}`,
          "x-branch-id": adminB.branchId,
        },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(foreignBranch.status).toBe(403);

    const rolesB = await rolesGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/roles`, {
        headers: { cookie: `__Host-erp_session=${adminB.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId }) },
    );
    expect(rolesB.status).toBe(200);
    const rolesBody = (await rolesB.json()) as { items: Array<{ id: string }> };
    const leak = await rolesGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/roles`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const leakBody = (await leak.json()) as { items: Array<{ id: string }> };
    expect(leakBody.items.some((item) => rolesBody.items.some((other) => other.id === item.id))).toBe(
      false,
    );
  });

  it("FORCE ROW LEVEL SECURITY sigue activo", async () => {
    const rows = await sqlApp<{ relforcerowsecurity: boolean }[]>`
      select relforcerowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and c.relname in ('tenants','branches','users','roles','audit_logs')
    `;
    expect(rows.every((row) => row.relforcerowsecurity)).toBe(true);
  });
});
