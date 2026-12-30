import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as folioListGet, POST as folioCreatePost } from "../../app/api/t/[tenantId]/folio-series/route.ts";
import { PATCH as folioPatch } from "../../app/api/t/[tenantId]/folio-series/[id]/route.ts";
import { POST as loginPost } from "../../app/api/login/route.ts";
import { POST as passwordPost } from "../../app/api/t/[tenantId]/password/change/route.ts";
import { issueLoginCsrfToken } from "../auth/csrf.ts";
import { hashPassword } from "../auth/password.ts";
import { closeValkey } from "../auth/valkey.ts";
import { createTenantWithAdmin } from "../bootstrap/create-tenant.ts";
import { closeDb } from "../db/client.ts";
import { runInTenantTx } from "../db/tx.ts";
import { FolioService } from "../folios/issue.ts";
import { formatFolio } from "../folios/format.ts";
import { createFolioSeries } from "../folios/series.ts";
import { handleRoute } from "../http/handler.ts";
import { AppError } from "../http/errors.ts";
import { runIdempotentTenantTx } from "../idempotency/run.ts";
import { uuidv7 } from "../ids.ts";
import { appSql, migratorSql } from "./db.ts";
import { testRfc } from "./rfc.ts";

const origin = "https://localhost";

function rfcOf(prefix: string): string {
  return testRfc(prefix);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

type ReadySession = {
  tenantId: string;
  userId: string;
  branchId: string;
  sessionId: string;
  csrfToken: string;
  rfc: string;
};

async function createReadyAdmin(prefix: string, login: string): Promise<ReadySession> {
  const rfc = rfcOf(prefix);
  const created = await createTenantWithAdmin({
    rfc,
    legalName: `Empresa ${prefix}`,
    adminLogin: login,
    adminName: `Admin ${prefix}`,
  });
  const csrf = issueLoginCsrfToken();
  const loginResponse = await loginPost(
    new Request("https://localhost/api/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: `__Host-erp_login_csrf=${csrf}`,
        "x-real-ip": "10.10.10.10",
      },
      body: JSON.stringify({
        rfc,
        login,
        password: created.temporaryPassword,
        csrf,
      }),
    }),
  );
  const loginBody = (await loginResponse.json()) as { csrfToken: string };
  const sessionCookie = loginResponse.headers
    .getSetCookie()
    .find((value) => value.startsWith("__Host-erp_session="));
  const sessionId = sessionCookie?.split(";")[0]?.split("=")[1] ?? "";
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
  const changedBody = (await changed.json()) as { csrfToken: string };
  return {
    tenantId: created.tenantId,
    userId: created.adminUserId,
    branchId: created.branchId,
    sessionId,
    csrfToken: changedBody.csrfToken,
    rfc,
  };
}

describe("folios e idempotencia", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  let adminA: ReadySession;
  let adminB: ReadySession;

  beforeAll(async () => {
    adminA = await createReadyAdmin("FFA", "adminffa");
    adminB = await createReadyAdmin("FFB", "adminffb");
  });

  afterAll(async () => {
    await sqlApp.end({ timeout: 5 });
    await sqlMigrator.end({ timeout: 5 });
    await closeDb();
    await closeValkey();
  });

  it("el formato crece cuando el consecutivo rebasa la longitud", () => {
    expect(formatFolio("OS", 1, 6)).toBe("OS-000001");
    expect(formatFolio("OS", 10, 6)).toBe("OS-000010");
    expect(formatFolio("OS", 1000000, 6)).toBe("OS-1000000");
  });

  it("administra series, deja bitácora y PATCH no rebobina nextNumber", async () => {
    const created = await folioCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/folio-series`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_session=${adminA.sessionId}`,
          "x-csrf-token": adminA.csrfToken,
          "x-branch-id": adminA.branchId,
        },
        body: JSON.stringify({
          branchId: adminA.branchId,
          documentType: "serie_admin",
          prefix: "sa",
          padLength: 6,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(created.status).toBe(200);
    const series = (await created.json()) as { id: string; nextNumber: string; prefix: string };
    expect(series.nextNumber).toBe("1");
    expect(series.prefix).toBe("SA");

    await sqlMigrator`
      update folio_series set next_number = 8 where id = ${series.id}::uuid
    `;

    const patched = await folioPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/folio-series/${series.id}`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          origin,
          cookie: `__Host-erp_session=${adminA.sessionId}`,
          "x-csrf-token": adminA.csrfToken,
          "x-branch-id": adminA.branchId,
        },
        body: JSON.stringify({ prefix: "SB", nextNumber: 1 }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: series.id }) },
    );
    expect(patched.status).toBe(200);
    const patchedBody = (await patched.json()) as { nextNumber: string; prefix: string };
    expect(patchedBody.prefix).toBe("SB");
    expect(patchedBody.nextNumber).toBe("8");

    const audits = await sqlMigrator<{ action: string }[]>`
      select action from audit_logs
      where tenant_id = ${adminA.tenantId}::uuid
        and entity = 'folio_series'
        and entity_id = ${series.id}::uuid
      order by created_at
    `;
    expect(audits.map((row) => row.action)).toEqual([
      "folio_series.created",
      "folio_series.updated",
    ]);
  });

  it("dos emisiones simultáneas obtienen folios distintos y el bloqueo va al final", async () => {
    await runInTenantTx(
      {
        requestId: uuidv7(),
        userId: adminA.userId,
        tenantId: adminA.tenantId,
        branchId: adminA.branchId,
        permission: "core.folios.manage",
      },
      "core.folios.manage",
      (tx, context) =>
        createFolioSeries(tx, context, {
          branchId: adminA.branchId,
          documentType: "emision_simultanea",
          prefix: "ES",
          padLength: 6,
        }),
      { requireBranch: true },
    );

    const issueOnce = () =>
      runInTenantTx(
        {
          requestId: uuidv7(),
          userId: adminA.userId,
          tenantId: adminA.tenantId,
          branchId: adminA.branchId,
          permission: "core.folios.manage",
        },
        "core.folios.manage",
        async (tx, context) => {
          await tx.execute(sql`select 1 as ready`);
          return FolioService.issue(tx, context, { documentType: "emision_simultanea" });
        },
        { requireBranch: true },
      );

    const [first, second] = await Promise.all([issueOnce(), issueOnce()]);
    const folios = [first.folio, second.folio].sort();
    expect(folios).toEqual(["ES-000001", "ES-000002"]);
    expect(first.folio).toMatch(/^ES-[0-9]+$/);
    expect(second.folio).not.toBe(first.folio);
  });

  it("una serie inactiva no emite y no hay dos series activas del mismo tipo", async () => {
    const series = await runInTenantTx(
      {
        requestId: uuidv7(),
        userId: adminA.userId,
        tenantId: adminA.tenantId,
        branchId: adminA.branchId,
        permission: "core.folios.manage",
      },
      "core.folios.manage",
      (tx, context) =>
        createFolioSeries(tx, context, {
          branchId: adminA.branchId,
          documentType: "serie_inactiva",
          prefix: "SI",
          padLength: 6,
        }),
      { requireBranch: true },
    );

    await expect(
      runInTenantTx(
        {
          requestId: uuidv7(),
          userId: adminA.userId,
          tenantId: adminA.tenantId,
          branchId: adminA.branchId,
          permission: "core.folios.manage",
        },
        "core.folios.manage",
        (tx, context) =>
          createFolioSeries(tx, context, {
            branchId: adminA.branchId,
            documentType: "serie_inactiva",
            prefix: "SX",
            padLength: 6,
          }),
        { requireBranch: true },
      ),
    ).rejects.toMatchObject({ status: 409, code: "conflict" });

    await sqlMigrator`
      update folio_series set status = 'inactiva' where id = ${series.id}::uuid
    `;

    await expect(
      runInTenantTx(
        {
          requestId: uuidv7(),
          userId: adminA.userId,
          tenantId: adminA.tenantId,
          branchId: adminA.branchId,
          permission: "core.folios.manage",
        },
        "core.folios.manage",
        (tx, context) => FolioService.issue(tx, context, { documentType: "serie_inactiva" }),
        { requireBranch: true },
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("reintento con el mismo contenido no emite un segundo folio", async () => {
    await runInTenantTx(
      {
        requestId: uuidv7(),
        userId: adminA.userId,
        tenantId: adminA.tenantId,
        branchId: adminA.branchId,
        permission: "core.folios.manage",
      },
      "core.folios.manage",
      (tx, context) =>
        createFolioSeries(tx, context, {
          branchId: adminA.branchId,
          documentType: "idem_folio",
          prefix: "IF",
          padLength: 6,
        }),
      { requireBranch: true },
    );

    const clientOperationId = uuidv7();
    const context = {
      requestId: uuidv7(),
      userId: adminA.userId,
      tenantId: adminA.tenantId,
      branchId: adminA.branchId,
      permission: "core.folios.manage",
    };
    const first = await runIdempotentTenantTx(
      context,
      "core.folios.manage",
      {
        clientOperationId,
        payload: { documentType: "idem_folio", note: "mismo" },
        execute: (tx, txContext) => FolioService.issue(tx, txContext, { documentType: "idem_folio" }),
      },
      { requireBranch: true },
    );
    const retry = await runIdempotentTenantTx(
      context,
      "core.folios.manage",
      {
        clientOperationId,
        payload: { note: "mismo", documentType: "idem_folio" },
        execute: (tx, txContext) => FolioService.issue(tx, txContext, { documentType: "idem_folio" }),
      },
      { requireBranch: true },
    );
    expect(retry.folio).toBe(first.folio);

    const next = await sqlMigrator<{ next_number: string }[]>`
      select next_number::text as next_number
      from folio_series
      where tenant_id = ${adminA.tenantId}::uuid
        and document_type = 'idem_folio'
    `;
    expect(next[0]?.next_number).toBe("2");
  });

  it("el segundo envío en curso responde 409 con Retry-After y sin error interno", async () => {
    const clientOperationId = uuidv7();
    const context = {
      requestId: uuidv7(),
      userId: adminA.userId,
      tenantId: adminA.tenantId,
      branchId: adminA.branchId,
      permission: "core.folios.manage",
    };
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = runIdempotentTenantTx(
      context,
      "core.folios.manage",
      {
        clientOperationId,
        payload: { step: "lento" },
        execute: async () => {
          await firstGate;
          return { ok: true };
        },
      },
      { requireBranch: true },
    );

    await sleep(150);
    const second = await handleRoute(
      new Request("https://localhost/api/t/demo", { method: "POST" }),
      async () => {
        await runIdempotentTenantTx(
          context,
          "core.folios.manage",
          {
            clientOperationId,
            payload: { step: "lento" },
            execute: async () => ({ ok: true }),
          },
          { requireBranch: true },
        );
        return new Response("no");
      },
    );
    expect(second.status).toBe(409);
    expect(second.headers.get("Retry-After")).toBe("1");
    const body = (await second.json()) as { error: { code: string } };
    expect(body.error.code).toBe("idempotency_in_progress");
    releaseFirst?.();
    await first;
  });

  it("contenido distinto u otro usuario producen conflicto sin devolver el resultado ajeno", async () => {
    const clientOperationId = uuidv7();
    const context = {
      requestId: uuidv7(),
      userId: adminA.userId,
      tenantId: adminA.tenantId,
      branchId: adminA.branchId,
      permission: "core.folios.manage",
    };
    const original = await runIdempotentTenantTx(
      context,
      "core.folios.manage",
      {
        clientOperationId,
        payload: { value: "uno" },
        execute: async () => ({ secret: "resultado-a" }),
      },
      { requireBranch: true },
    );
    expect(original.secret).toBe("resultado-a");

    const different = await handleRoute(
      new Request("https://localhost/api/t/demo", { method: "POST" }),
      async () => {
        await runIdempotentTenantTx(
          context,
          "core.folios.manage",
          {
            clientOperationId,
            payload: { value: "dos" },
            execute: async () => ({ secret: "no" }),
          },
          { requireBranch: true },
        );
        return new Response("no");
      },
    );
    expect(different.status).toBe(409);
    expect(different.headers.get("Retry-After")).toBeNull();
    const differentBody = (await different.json()) as { error: { code: string } };
    expect(differentBody.error.code).toBe("idempotency_conflict");

    const otherUserId = uuidv7();
    const capturaRole = await sqlMigrator<{ id: string }[]>`
      select id from roles
      where tenant_id = ${adminA.tenantId}::uuid and code = 'captura'
    `;
    const passwordHash = await hashPassword("otra-clave-12");
    await sqlMigrator`
      insert into users (id, tenant_id, login, display_name, status, must_change_password, created_by, created_at, updated_by, updated_at)
      values (${otherUserId}::uuid, ${adminA.tenantId}::uuid, 'otrofolio', 'Otro Folio', 'activo', false, ${adminA.userId}::uuid, now(), ${adminA.userId}::uuid, now())
    `;
    await sqlMigrator`
      insert into user_credentials (user_id, tenant_id, password_hash, temporary_expires_at, created_by, created_at, updated_by, updated_at)
      values (${otherUserId}::uuid, ${adminA.tenantId}::uuid, ${passwordHash}, null, ${adminA.userId}::uuid, now(), ${adminA.userId}::uuid, now())
    `;
    await sqlMigrator`
      insert into user_roles (tenant_id, user_id, role_id, created_by, created_at)
      values (${adminA.tenantId}::uuid, ${otherUserId}::uuid, ${capturaRole[0]!.id}::uuid, ${adminA.userId}::uuid, now())
    `;
    await sqlMigrator`
      insert into role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
      values (${adminA.tenantId}::uuid, ${capturaRole[0]!.id}::uuid, 'core.folios.manage', ${adminA.userId}::uuid, now())
      on conflict do nothing
    `;
    await sqlMigrator`
      insert into user_branches (tenant_id, user_id, branch_id, created_by, created_at)
      values (${adminA.tenantId}::uuid, ${otherUserId}::uuid, ${adminA.branchId}::uuid, ${adminA.userId}::uuid, now())
    `;

    const other = await handleRoute(
      new Request("https://localhost/api/t/demo", { method: "POST" }),
      async () => {
        const result = await runIdempotentTenantTx(
          {
            requestId: uuidv7(),
            userId: otherUserId,
            tenantId: adminA.tenantId,
            branchId: adminA.branchId,
            permission: "core.folios.manage",
          },
          "core.folios.manage",
          {
            clientOperationId,
            payload: { value: "uno" },
            execute: async () => ({ secret: "resultado-b" }),
          },
          { requireBranch: true },
        );
        return Response.json(result);
      },
    );
    expect(other.status).toBe(409);
    expect(other.headers.get("Retry-After")).toBeNull();
    const otherBody = (await other.json()) as { error?: { code: string }; secret?: string };
    expect(otherBody.error?.code).toBe("idempotency_conflict");
    expect(otherBody.secret).toBeUndefined();

    const audits = await sqlMigrator<{ action: string }[]>`
      select action from audit_logs
      where tenant_id = ${adminA.tenantId}::uuid
        and action = 'idempotency_conflict'
    `;
    expect(audits.length).toBeGreaterThanOrEqual(2);
  });

  it("un intento vencido no cierra la llave después de que otro la retomó", async () => {
    const clientOperationId = uuidv7();
    const context = {
      requestId: uuidv7(),
      userId: adminA.userId,
      tenantId: adminA.tenantId,
      branchId: adminA.branchId,
      permission: "core.folios.manage",
    };
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstStarted = false;

    const first = runIdempotentTenantTx(
      context,
      "core.folios.manage",
      {
        clientOperationId,
        payload: { step: "fencing" },
        execute: async () => {
          firstStarted = true;
          await firstGate;
          return { owner: "primero" };
        },
      },
      { requireBranch: true },
    );

    while (!firstStarted) {
      await sleep(20);
    }
    await sqlMigrator`
      update idempotency_keys
      set lease_until = now() - interval '1 second'
      where tenant_id = ${adminA.tenantId}::uuid
        and client_operation_id = ${clientOperationId}::uuid
    `;

    const second = await runIdempotentTenantTx(
      context,
      "core.folios.manage",
      {
        clientOperationId,
        payload: { step: "fencing" },
        execute: async () => ({ owner: "segundo" }),
      },
      { requireBranch: true },
    );
    expect(second.owner).toBe("segundo");

    releaseFirst?.();
    await expect(first).rejects.toBeInstanceOf(AppError);

    const stored = await sqlMigrator<{ status: string; response: { owner: string } }[]>`
      select status, response
      from idempotency_keys
      where tenant_id = ${adminA.tenantId}::uuid
        and client_operation_id = ${clientOperationId}::uuid
    `;
    expect(stored[0]?.status).toBe("completed");
    expect(stored[0]?.response.owner).toBe("segundo");
  });

  it("sin permiso, otra empresa, pestaña ajena o sucursal no asignada quedan bloqueados", async () => {
    const capturaId = uuidv7();
    const capturaRole = await sqlMigrator<{ id: string }[]>`
      select id from roles
      where tenant_id = ${adminA.tenantId}::uuid and code = 'solo_lectura'
    `;
    const passwordHash = await hashPassword("lectura-clave-12");
    await sqlMigrator`
      insert into users (id, tenant_id, login, display_name, status, must_change_password, created_by, created_at, updated_by, updated_at)
      values (${capturaId}::uuid, ${adminA.tenantId}::uuid, 'lectorfolio', 'Lector', 'activo', false, ${adminA.userId}::uuid, now(), ${adminA.userId}::uuid, now())
    `;
    await sqlMigrator`
      insert into user_credentials (user_id, tenant_id, password_hash, temporary_expires_at, created_by, created_at, updated_by, updated_at)
      values (${capturaId}::uuid, ${adminA.tenantId}::uuid, ${passwordHash}, null, ${adminA.userId}::uuid, now(), ${adminA.userId}::uuid, now())
    `;
    await sqlMigrator`
      insert into user_roles (tenant_id, user_id, role_id, created_by, created_at)
      values (${adminA.tenantId}::uuid, ${capturaId}::uuid, ${capturaRole[0]!.id}::uuid, ${adminA.userId}::uuid, now())
    `;
    await sqlMigrator`
      insert into user_branches (tenant_id, user_id, branch_id, created_by, created_at)
      values (${adminA.tenantId}::uuid, ${capturaId}::uuid, ${adminA.branchId}::uuid, ${adminA.userId}::uuid, now())
    `;

    await expect(
      runInTenantTx(
        {
          requestId: uuidv7(),
          userId: capturaId,
          tenantId: adminA.tenantId,
          branchId: adminA.branchId,
          permission: "core.folios.manage",
        },
        "core.folios.manage",
        async () => "no",
        { requireBranch: true },
      ),
    ).rejects.toMatchObject({ status: 403 });

    const listedB = await folioListGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/folio-series`, {
        headers: {
          cookie: `__Host-erp_session=${adminA.sessionId}`,
          "x-branch-id": adminA.branchId,
        },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId }) },
    );
    expect(listedB.status).toBe(403);

    const otherTab = await folioListGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/folio-series`, {
        headers: {
          cookie: `__Host-erp_session=${adminA.sessionId}`,
          "x-branch-id": adminB.branchId,
        },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId }) },
    );
    expect(otherTab.status).toBe(403);

    const foreignBranch = uuidv7();
    await sqlMigrator`
      insert into branches (id, tenant_id, code, name, status, created_by, created_at, updated_by, updated_at)
      values (${foreignBranch}::uuid, ${adminA.tenantId}::uuid, 'NORTE', 'Norte', 'activa', ${adminA.userId}::uuid, now(), ${adminA.userId}::uuid, now())
    `;
    const unassigned = await folioListGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/folio-series`, {
        headers: {
          cookie: `__Host-erp_session=${adminA.sessionId}`,
          "x-branch-id": foreignBranch,
        },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(unassigned.status).toBe(403);

    const missingBranch = await folioListGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/folio-series`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(missingBranch.status).toBe(400);

    await sqlApp.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${adminA.userId}, true)`;
      await tx`select set_config('app.tenant_id', ${adminA.tenantId}, true)`;
      const rows = await tx<{ tenant_id: string }[]>`select tenant_id from folio_series`;
      expect(rows.every((row) => row.tenant_id === adminA.tenantId)).toBe(true);
    });
  });
});
