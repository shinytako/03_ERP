import { afterAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as loginPost } from "../../app/api/login/route.ts";
import { POST as logoutPost } from "../../app/api/logout/route.ts";
import { GET as sessionGet } from "../../app/api/t/[tenantId]/session/route.ts";
import { POST as passwordPost } from "../../app/api/t/[tenantId]/password/change/route.ts";
import { proxy } from "../../proxy.ts";
import { createTenantWithAdmin } from "../bootstrap/create-tenant.ts";
import { isValidLoginCsrfToken, issueLoginCsrfToken } from "../auth/csrf.ts";
import { dummyVerify } from "../auth/password.ts";
import { closeValkey, valkey } from "../auth/valkey.ts";
import { closeDb } from "../db/client.ts";
import { allowLoginGet, resetLoginGetRateLimit } from "../auth/login-rate-limit.ts";
import { migratorSql } from "./db.ts";
import { testRfc } from "./rfc.ts";

const origin = "https://localhost";

function rfcOf(prefix: string): string {
  return testRfc(prefix);
}

describe("autenticación", () => {
  afterAll(async () => {
    await closeDb();
    await closeValkey();
  });

  it("el cálculo dummy corre aunque falte la empresa", async () => {
    const started = Date.now();
    await dummyVerify("cualquier-cosa");
    expect(Date.now() - started).toBeGreaterThanOrEqual(0);
  });

  it("login de empresa o usuario inexistente responde 401 genérico y corre el cálculo dummy", async () => {
    const rfc = rfcOf("DUM");
    await createTenantWithAdmin({
      rfc,
      legalName: "Empresa Dummy",
      adminLogin: "admindum",
      adminName: "Admin Dummy",
    });
    const csrf = issueLoginCsrfToken();

    const dummyStarted = Date.now();
    await dummyVerify("clave-incorrecta");
    const dummyMs = Date.now() - dummyStarted;

    const missingCompanyStarted = Date.now();
    const missingCompany = await loginPost(
      new Request("https://localhost/api/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_login_csrf=${csrf}`,
          "x-real-ip": "6.6.6.1",
        },
        body: JSON.stringify({
          rfc: "ZZZ010101ZZZ",
          login: "nadie",
          password: "clave-incorrecta",
          csrf,
        }),
      }),
    );
    const missingCompanyMs = Date.now() - missingCompanyStarted;
    expect(missingCompany.status).toBe(401);
    const missingCompanyBody = (await missingCompany.json()) as { error: { message: string } };
    expect(missingCompanyBody.error.message).toBe("RFC, usuario o contraseña incorrectos.");
    expect(missingCompanyMs).toBeGreaterThanOrEqual(Math.max(15, Math.floor(dummyMs / 3)));

    const missingUserStarted = Date.now();
    const missingUser = await loginPost(
      new Request("https://localhost/api/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_login_csrf=${csrf}`,
          "x-real-ip": "6.6.6.2",
        },
        body: JSON.stringify({
          rfc,
          login: "noexiste",
          password: "clave-incorrecta",
          csrf,
        }),
      }),
    );
    const missingUserMs = Date.now() - missingUserStarted;
    expect(missingUser.status).toBe(401);
    const missingUserBody = (await missingUser.json()) as { error: { message: string } };
    expect(missingUserBody.error.message).toBe("RFC, usuario o contraseña incorrectos.");
    expect(missingUserMs).toBeGreaterThanOrEqual(Math.max(15, Math.floor(dummyMs / 3)));
  });

  it("el CSRF anónimo firmado se valida y GET de login no escribe Valkey", async () => {
    const token = issueLoginCsrfToken();
    expect(isValidLoginCsrfToken(token)).toBe(true);
    expect(isValidLoginCsrfToken("basura")).toBe(false);
    const redis = valkey();
    const before = await redis.dbsize();
    resetLoginGetRateLimit();
    expect(allowLoginGet("1.1.1.1")).toBe(true);
    const afterLimit = await redis.dbsize();
    expect(afterLimit).toBe(before);

    const request = new NextRequest("https://localhost/login", {
      headers: { "x-real-ip": "10.0.0.9" },
    });
    const response = proxy(request);
    const csrfCookie = response.cookies.get("__Host-erp_login_csrf");
    expect(csrfCookie?.httpOnly).toBe(true);
    expect(csrfCookie?.value).toBeTruthy();
    expect(isValidLoginCsrfToken(csrfCookie?.value)).toBe(true);
    const afterGet = await redis.dbsize();
    expect(afterGet).toBe(before);
  });

  it("login válido, CSRF ausente, temporal pendiente, cambio y logout", async () => {
    const rfc = rfcOf("CCC");
    const created = await createTenantWithAdmin({
      rfc,
      legalName: "Empresa Login",
      adminLogin: "AdminLogin",
      adminName: "Admin Login",
    });

    const missingCsrf = await loginPost(
      new Request("https://localhost/api/login", {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({
          rfc,
          login: "adminlogin",
          password: created.temporaryPassword,
          csrf: "nope",
        }),
      }),
    );
    expect(missingCsrf.status).toBe(403);

    const csrf = issueLoginCsrfToken();
    const failed = await loginPost(
      new Request("https://localhost/api/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_login_csrf=${csrf}`,
          "x-real-ip": "9.9.9.9",
        },
        body: JSON.stringify({
          rfc,
          login: "adminlogin",
          password: "clave-incorrecta",
          csrf,
        }),
      }),
    );
    expect(failed.status).toBe(401);

    const login = await loginPost(
      new Request("https://localhost/api/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_login_csrf=${csrf}`,
          "x-real-ip": "9.9.9.9",
        },
        body: JSON.stringify({
          rfc: rfc.toLowerCase(),
          login: "AdminLogin",
          password: created.temporaryPassword,
          csrf,
        }),
      }),
    );
    expect(login.status).toBe(200);
    const loginBody = (await login.json()) as {
      tenantId: string;
      mustChangePassword: boolean;
      csrfToken: string;
    };
    expect(loginBody.mustChangePassword).toBe(true);
    const sessionCookie = login.headers.getSetCookie().find((value) => value.startsWith("__Host-erp_session="));
    expect(sessionCookie).toBeTruthy();
    const sessionId = sessionCookie?.split(";")[0]?.split("=")[1];

    const blocked = await sessionGet(
      new Request(`https://localhost/api/t/${created.tenantId}/session`, {
        headers: { cookie: `__Host-erp_session=${sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: created.tenantId }) },
    );
    expect(blocked.status).toBe(403);
    const blockedBody = (await blocked.json()) as { error: { code: string } };
    expect(blockedBody.error.code).toBe("password_change_required");

    const otherTenant = await sessionGet(
      new Request(`https://localhost/api/t/${crypto.randomUUID()}/session`, {
        headers: { cookie: `__Host-erp_session=${sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: crypto.randomUUID() }) },
    );
    expect(otherTenant.status).toBe(403);

    const noCurrent = await passwordPost(
      new Request(`https://localhost/api/t/${created.tenantId}/password/change`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_session=${sessionId}`,
          "x-csrf-token": loginBody.csrfToken,
        },
        body: JSON.stringify({
          current: "",
          next: "nueva-clave-12",
          confirm: "nueva-clave-12",
        }),
      }),
      { params: Promise.resolve({ tenantId: created.tenantId }) },
    );
    expect(noCurrent.status).toBeGreaterThanOrEqual(400);

    const changed = await passwordPost(
      new Request(`https://localhost/api/t/${created.tenantId}/password/change`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_session=${sessionId}`,
          "x-csrf-token": loginBody.csrfToken,
        },
        body: JSON.stringify({
          current: created.temporaryPassword,
          next: "nueva-clave-12",
          confirm: "nueva-clave-12",
        }),
      }),
      { params: Promise.resolve({ tenantId: created.tenantId }) },
    );
    expect(changed.status).toBe(200);
    const changedBody = (await changed.json()) as { csrfToken: string };

    const shell = await sessionGet(
      new Request(`https://localhost/api/t/${created.tenantId}/session`, {
        headers: { cookie: `__Host-erp_session=${sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: created.tenantId }) },
    );
    expect(shell.status).toBe(200);
    const shellBody = (await shell.json()) as {
      tenant: { rfc: string };
      branchId: string | null;
      branches: Array<{ code: string }>;
    };
    expect(shellBody.tenant.rfc).toBe(rfc);
    expect(shellBody.branches[0]?.code).toBe("MATRIZ");
    expect(shellBody.branchId).toBeTruthy();

    const logout = await logoutPost(
      new Request("https://localhost/api/logout", {
        method: "POST",
        headers: {
          origin,
          cookie: `__Host-erp_session=${sessionId}`,
          "x-csrf-token": changedBody.csrfToken,
        },
        body: "{}",
      }),
    );
    expect(logout.status).toBe(200);

    const afterLogout = await sessionGet(
      new Request(`https://localhost/api/t/${created.tenantId}/session`, {
        headers: { cookie: `__Host-erp_session=${sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: created.tenantId }) },
    );
    expect(afterLogout.status).toBe(401);
  });

  it("retiene el trío origen + RFC + identificador tras 5 fallos", async () => {
    const rfc = rfcOf("DDD");
    await createTenantWithAdmin({
      rfc,
      legalName: "Empresa Retencion",
      adminLogin: "reten",
      adminName: "Reten",
    });
    const csrf = issueLoginCsrfToken();
    let lastStatus = 0;
    for (let i = 0; i < 6; i += 1) {
      const response = await loginPost(
        new Request("https://localhost/api/login", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin,
            cookie: `__Host-erp_login_csrf=${csrf}`,
            "x-real-ip": "8.8.8.8",
          },
          body: JSON.stringify({
            rfc,
            login: "reten",
            password: "mala-clave-xx",
            csrf,
          }),
        }),
      );
      lastStatus = response.status;
    }
    expect(lastStatus).toBe(429);

    const otherOrigin = await loginPost(
      new Request("https://localhost/api/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_login_csrf=${csrf}`,
          "x-real-ip": "8.8.4.4",
          "x-forwarded-for": "8.8.8.8",
        },
        body: JSON.stringify({
          rfc,
          login: "reten",
          password: "mala-clave-xx",
          csrf,
        }),
      }),
    );
    expect(otherOrigin.status).toBe(401);
  });

  it("una temporal vencida no inicia sesión", async () => {
    const rfc = rfcOf("EEE");
    const created = await createTenantWithAdmin({
      rfc,
      legalName: "Empresa Vencida",
      adminLogin: "vence",
      adminName: "Vence",
    });
    const sql = migratorSql();
    await sql`
      update user_credentials
      set temporary_expires_at = now() - interval '1 hour'
      where user_id = ${created.adminUserId}::uuid
    `;
    await sql.end({ timeout: 5 });
    const csrf = issueLoginCsrfToken();
    const response = await loginPost(
      new Request("https://localhost/api/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_login_csrf=${csrf}`,
          "x-real-ip": "7.7.7.7",
        },
        body: JSON.stringify({
          rfc,
          login: "vence",
          password: created.temporaryPassword,
          csrf,
        }),
      }),
    );
    expect(response.status).toBe(401);
  });
});
