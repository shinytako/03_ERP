import { spawn } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import { PATCH as companyPatch } from "../../app/api/t/[tenantId]/company/route.ts";
import { POST as loginPost } from "../../app/api/login/route.ts";
import { POST as passwordPost } from "../../app/api/t/[tenantId]/password/change/route.ts";
import { GET as sessionGet } from "../../app/api/t/[tenantId]/session/route.ts";
import { POST as userCreatePost } from "../../app/api/t/[tenantId]/users/route.ts";
import { issueLoginCsrfToken } from "../auth/csrf.ts";
import { createSession } from "../auth/session.ts";
import { closeValkey } from "../auth/valkey.ts";
import { closeDb } from "../db/client.ts";
import {
  PlatformError,
  platformCorrectRfc,
  platformCreateTenant,
  platformReactivateTenant,
  platformRescueAdmin,
  platformSuspendTenant,
  readPlatformAuditLogs,
} from "../platform/commands.ts";
import { appSql, migratorSql } from "./db.ts";
import { testRfc } from "./rfc.ts";

const origin = "https://localhost";

function rfcOf(prefix: string): string {
  return testRfc(prefix);
}

type ReadySession = {
  tenantId: string;
  userId: string;
  rfc: string;
  login: string;
  password: string;
  sessionId: string;
  csrfToken: string;
};

async function loginRequest(input: {
  rfc: string;
  login: string;
  password: string;
  ip: string;
}): Promise<Response> {
  const csrf = issueLoginCsrfToken();
  return loginPost(
    new Request("https://localhost/api/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: `__Host-erp_login_csrf=${csrf}`,
        "x-real-ip": input.ip,
      },
      body: JSON.stringify({
        rfc: input.rfc,
        login: input.login,
        password: input.password,
        csrf,
      }),
    }),
  );
}

async function loginAndChange(input: {
  rfc: string;
  login: string;
  password: string;
  tenantId: string;
  nextPassword: string;
  ip: string;
}): Promise<{ sessionId: string; csrfToken: string }> {
  const loginResponse = await loginRequest(input);
  expect(loginResponse.status).toBe(200);
  const loginBody = (await loginResponse.json()) as {
    csrfToken: string;
    mustChangePassword: boolean;
  };
  const sessionCookie = loginResponse.headers
    .getSetCookie()
    .find((value) => value.startsWith("__Host-erp_session="));
  const sessionId = sessionCookie?.split(";")[0]?.split("=")[1] ?? "";
  if (!loginBody.mustChangePassword) {
    return { sessionId, csrfToken: loginBody.csrfToken };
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
        next: input.nextPassword,
        confirm: input.nextPassword,
      }),
    }),
    { params: Promise.resolve({ tenantId: input.tenantId }) },
  );
  expect(changed.status).toBe(200);
  const changedBody = (await changed.json()) as { csrfToken: string };
  return { sessionId, csrfToken: changedBody.csrfToken };
}

async function createReadyAdmin(prefix: string, login: string): Promise<ReadySession> {
  const rfc = rfcOf(prefix);
  const created = await platformCreateTenant({
    rfc: rfc.toLowerCase(),
    legalName: `Empresa ${prefix}`,
    adminLogin: login,
    adminName: `Admin ${prefix}`,
  });
  const password = "nueva-clave-12";
  const session = await loginAndChange({
    rfc: rfc.toLowerCase(),
    login,
    password: created.temporaryPassword,
    tenantId: created.tenantId,
    nextPassword: password,
    ip: "10.20.30.40",
  });
  return {
    tenantId: created.tenantId,
    userId: "",
    rfc: created.rfc,
    login: created.login,
    password,
    sessionId: session.sessionId,
    csrfToken: session.csrfToken,
  };
}

function runCli(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["--env-file=.env.local", "src/core/cli/platform.ts", ...args],
      { cwd: process.cwd() },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

describe("CLI de plataforma", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();

  afterAll(async () => {
    const development = await sqlMigrator<{ status: string }[]>`
      select status from tenants where rfc = 'AAA010101AAA'
    `;
    if (development[0]) {
      expect(development[0].status).toBe("activa");
    }
    await sqlApp.end({ timeout: 5 });
    await sqlMigrator.end({ timeout: 5 });
    await closeDb();
    await closeValkey();
  });

  it("tenant create da de alta otra empresa y su administrador entra con ese RFC", async () => {
    const rfc = rfcOf("PLA");
    const created = await platformCreateTenant({
      rfc: rfc.toLowerCase(),
      legalName: "Empresa Plataforma A",
      adminLogin: "AdminPla",
      adminName: "Admin PLA",
    });
    expect(created.rfc).toBe(rfc);
    expect(created.temporaryPassword.length).toBeGreaterThanOrEqual(12);

    const settings = await sqlMigrator<{ costing_policy: string | null }[]>`
      select costing_policy from tenant_settings where tenant_id = ${created.tenantId}::uuid
    `;
    expect(settings[0]?.costing_policy).toBeNull();

    const login = await loginRequest({
      rfc: rfc.toLowerCase(),
      login: "adminpla",
      password: created.temporaryPassword,
      ip: "10.20.30.41",
    });
    expect(login.status).toBe(200);
    const body = (await login.json()) as { tenantId: string };
    expect(body.tenantId).toBe(created.tenantId);

    const audit = await readPlatformAuditLogs({
      tenantId: created.tenantId,
      action: "tenant_created",
    });
    expect(audit.length).toBeGreaterThan(0);

    const appRead = sqlApp;
    await expect(appRead`select id from platform_audit_logs limit 1`).rejects.toThrow();
  });

  it("el CLI tenant create muestra la temporal una sola vez", async () => {
    const rfc = rfcOf("PLB");
    const result = await runCli([
      "tenant",
      "create",
      "--rfc",
      rfc,
      "--legal-name",
      "Empresa CLI B",
      "--admin-login",
      "adminplb",
      "--admin-name",
      "Admin PLB",
    ]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Contraseña temporal (un solo uso):");
    const match = result.stdout.match(/Contraseña temporal \(un solo uso\): (\S+)/);
    expect(match?.[1]?.length).toBeGreaterThanOrEqual(12);
    const second = await runCli([
      "tenant",
      "create",
      "--rfc",
      rfc,
      "--legal-name",
      "Empresa CLI B",
      "--admin-login",
      "adminplb",
      "--admin-name",
      "Admin PLB",
    ]);
    expect(second.code).toBe(1);
  });

  it("correct-rfc cambia el RFC y el administrador sigue sin poder cambiarlo por PATCH", async () => {
    const admin = await createReadyAdmin("PLC", "adminplc");
    const nuevo = rfcOf("PLD");
    await platformCorrectRfc({
      rfcActual: admin.rfc.toLowerCase(),
      rfcNuevo: nuevo.toLowerCase(),
      reason: "RFC capturado con error",
    });

    const oldLogin = await loginRequest({
      rfc: admin.rfc,
      login: admin.login,
      password: admin.password,
      ip: "10.20.30.42",
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await loginRequest({
      rfc: nuevo.toLowerCase(),
      login: admin.login,
      password: admin.password,
      ip: "10.20.30.43",
    });
    expect(newLogin.status).toBe(200);

    const patch = await companyPatch(
      new Request(`https://localhost/api/t/${admin.tenantId}/company`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_session=${admin.sessionId}`,
          "x-csrf-token": admin.csrfToken,
        },
        body: JSON.stringify({
          legalName: "Empresa PLC",
          rfc: admin.rfc,
        }),
      }),
      { params: Promise.resolve({ tenantId: admin.tenantId }) },
    );
    expect(patch.status).toBe(400);

    const stored = await sqlMigrator<{ rfc: string }[]>`
      select rfc from tenants where id = ${admin.tenantId}::uuid
    `;
    expect(stored[0]?.rfc).toBe(nuevo);

    const audit = await readPlatformAuditLogs({
      tenantId: admin.tenantId,
      action: "tenant_rfc_corrected",
    });
    expect(audit[0]?.reason).toBe("RFC capturado con error");
  });

  it("suspender impide el login y el paso 10 rechaza una sesión residual; reactivar no restaura sesiones viejas", async () => {
    const admin = await createReadyAdmin("PLE", "adminple");
    const sessionBefore = await sessionGet(
      new Request(`https://localhost/api/t/${admin.tenantId}/session`, {
        headers: { cookie: `__Host-erp_session=${admin.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: admin.tenantId }) },
    );
    expect(sessionBefore.status).toBe(200);

    await platformSuspendTenant({
      rfc: admin.rfc.toLowerCase(),
      reason: "Suspensión de prueba",
    });

    const loginSuspended = await loginRequest({
      rfc: admin.rfc,
      login: admin.login,
      password: admin.password,
      ip: "10.20.30.44",
    });
    expect(loginSuspended.status).toBe(401);
    expect(loginSuspended.headers.getSetCookie().some((value) => value.startsWith("__Host-erp_session="))).toBe(
      false,
    );

    const oldSession = await sessionGet(
      new Request(`https://localhost/api/t/${admin.tenantId}/session`, {
        headers: { cookie: `__Host-erp_session=${admin.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: admin.tenantId }) },
    );
    expect(oldSession.status).toBe(401);

    const users = await sqlMigrator<{ id: string }[]>`
      select id from users where tenant_id = ${admin.tenantId}::uuid and login = ${admin.login}
    `;
    const residual = await createSession({
      userId: users[0]?.id ?? "",
      tenantId: admin.tenantId,
      branchId: null,
    });
    const residualGet = await sessionGet(
      new Request(`https://localhost/api/t/${admin.tenantId}/session`, {
        headers: { cookie: `__Host-erp_session=${residual.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: admin.tenantId }) },
    );
    expect(residualGet.status).toBe(403);

    await platformReactivateTenant({
      rfc: admin.rfc,
      reason: "Reactivación de prueba",
    });

    const oldAfter = await sessionGet(
      new Request(`https://localhost/api/t/${admin.tenantId}/session`, {
        headers: { cookie: `__Host-erp_session=${admin.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: admin.tenantId }) },
    );
    expect(oldAfter.status).toBe(401);

    const loginAgain = await loginRequest({
      rfc: admin.rfc.toLowerCase(),
      login: admin.login,
      password: admin.password,
      ip: "10.20.30.45",
    });
    expect(loginAgain.status).toBe(200);

    const auditSuspend = await readPlatformAuditLogs({
      tenantId: admin.tenantId,
      action: "tenant_suspended",
    });
    const auditReactivate = await readPlatformAuditLogs({
      tenantId: admin.tenantId,
      action: "tenant_reactivated",
    });
    expect(auditSuspend.length).toBeGreaterThan(0);
    expect(auditReactivate.length).toBeGreaterThan(0);
  });

  it("el rescate de administrador entrega temporal nueva, invalida sesiones y rechaza un login que no es company_admin", async () => {
    const admin = await createReadyAdmin("PLF", "adminplf");
    const roles = await sqlMigrator<{ id: string }[]>`
      select id from roles
      where tenant_id = ${admin.tenantId}::uuid and code = 'captura'
    `;
    const branches = await sqlMigrator<{ id: string }[]>`
      select id from branches where tenant_id = ${admin.tenantId}::uuid and code = 'MATRIZ'
    `;
    const createdUser = await userCreatePost(
      new Request(`https://localhost/api/t/${admin.tenantId}/users`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_session=${admin.sessionId}`,
          "x-csrf-token": admin.csrfToken,
        },
        body: JSON.stringify({
          login: "capturaplf",
          displayName: "Captura PLF",
          roleIds: [roles[0]?.id],
          branchIds: [branches[0]?.id],
        }),
      }),
      { params: Promise.resolve({ tenantId: admin.tenantId }) },
    );
    expect(createdUser.status).toBe(200);

    await expect(
      platformRescueAdmin({
        rfc: admin.rfc,
        login: "capturaplf",
        reason: "No es administrador",
      }),
    ).rejects.toBeInstanceOf(PlatformError);

    const previousPassword = admin.password;
    const rescued = await platformRescueAdmin({
      rfc: admin.rfc.toLowerCase(),
      login: "AdminPlf",
      reason: "Olvido de contraseña",
    });
    expect(rescued.temporaryPassword.length).toBeGreaterThanOrEqual(12);
    expect(rescued.temporaryPassword).not.toBe(previousPassword);

    const oldSession = await sessionGet(
      new Request(`https://localhost/api/t/${admin.tenantId}/session`, {
        headers: { cookie: `__Host-erp_session=${admin.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: admin.tenantId }) },
    );
    expect(oldSession.status).toBe(401);

    const oldPassword = await loginRequest({
      rfc: admin.rfc,
      login: admin.login,
      password: previousPassword,
      ip: "10.20.30.46",
    });
    expect(oldPassword.status).toBe(401);

    const newLogin = await loginRequest({
      rfc: admin.rfc,
      login: admin.login,
      password: rescued.temporaryPassword,
      ip: "10.20.30.47",
    });
    expect(newLogin.status).toBe(200);
    const newBody = (await newLogin.json()) as { mustChangePassword: boolean };
    expect(newBody.mustChangePassword).toBe(true);

    const audit = await readPlatformAuditLogs({
      tenantId: admin.tenantId,
      action: "admin_password_rescued",
    });
    expect(audit[0]?.login).toBe("adminplf");
    expect(JSON.stringify(audit[0])).not.toContain(previousPassword);
    expect(JSON.stringify(audit[0])).not.toContain(rescued.temporaryPassword);
  });

  it("RFC abc y ABC identifican la misma empresa", async () => {
    const rfc = rfcOf("PLG");
    const created = await platformCreateTenant({
      rfc: rfc.toLowerCase(),
      legalName: "Empresa PLG",
      adminLogin: "adminplg",
      adminName: "Admin PLG",
    });
    const lower = await loginRequest({
      rfc: rfc.toLowerCase(),
      login: "adminplg",
      password: created.temporaryPassword,
      ip: "10.20.30.48",
    });
    const upper = await loginRequest({
      rfc: rfc.toUpperCase(),
      login: "AdminPlg",
      password: created.temporaryPassword,
      ip: "10.20.30.49",
    });
    expect(lower.status).toBe(200);
    expect(upper.status).toBe(200);
    const lowerBody = (await lower.json()) as { tenantId: string };
    const upperBody = (await upper.json()) as { tenantId: string };
    expect(lowerBody.tenantId).toBe(created.tenantId);
    expect(upperBody.tenantId).toBe(created.tenantId);
  });

  it("empresa A no opera con la sesión de empresa B", async () => {
    const adminA = await createReadyAdmin("PLH", "adminplh");
    const adminB = await createReadyAdmin("PLI", "adminpli");
    const crossed = await sessionGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/session`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId }) },
    );
    expect(crossed.status).toBe(403);
  });
});
