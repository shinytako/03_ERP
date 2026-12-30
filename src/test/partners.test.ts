import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as auditGet } from "@/app/api/t/[tenantId]/audit-logs/route";
import { PATCH as modulesPatch } from "@/app/api/t/[tenantId]/modules/route";
import { POST as confirmPost } from "@/app/api/t/[tenantId]/parties/[id]/confirm/route";
import { POST as discardPost } from "@/app/api/t/[tenantId]/parties/[id]/discard/route";
import { POST as rfcPost } from "@/app/api/t/[tenantId]/parties/[id]/rfc/route";
import { POST as voidPost } from "@/app/api/t/[tenantId]/parties/[id]/void/route";
import { GET as partyGet, PATCH as partyPatch } from "@/app/api/t/[tenantId]/parties/[id]/route";
import { GET as partiesGet, POST as partiesPost } from "@/app/api/t/[tenantId]/parties/route";
import { POST as roleCreatePost } from "@/app/api/t/[tenantId]/roles/route";
import { POST as userCreatePost } from "@/app/api/t/[tenantId]/users/route";
import { POST as loginPost } from "@/app/api/login/route";
import { POST as passwordPost } from "@/app/api/t/[tenantId]/password/change/route";
import { issueLoginCsrfToken } from "@/core/auth/csrf";
import { closeValkey } from "@/core/auth/valkey";
import { createTenantWithAdmin } from "@/core/bootstrap/create-tenant";
import { closeDb } from "@/core/db/client";
import { runInTenantTx } from "@/core/db/tx";
import { uuidv7 } from "@/core/ids";
import { PartnersService } from "@/modules/partners/public";
import { appSql, migratorSql } from "@/core/test/db";
import { testRfc } from "@/core/test/rfc";

const origin = "https://localhost";

function rfcOf(prefix: string): string {
  return testRfc(prefix);
}

function partyRfc(prefix: string, suffix: string): string {
  return `${prefix}010101${suffix}`.slice(0, 12);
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
}): Promise<{ sessionId: string; csrfToken: string }> {
  const csrf = issueLoginCsrfToken();
  const loginResponse = await loginPost(
    new Request("https://localhost/api/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: `__Host-erp_login_csrf=${csrf}`,
        "x-real-ip": "10.10.10.40",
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
  const loginBody = (await loginResponse.json()) as { csrfToken: string };
  const sessionCookie = loginResponse.headers
    .getSetCookie()
    .find((value) => value.startsWith("__Host-erp_session="));
  const sessionId = sessionCookie?.split(";")[0]?.split("=")[1] ?? "";
  if (!input.changeTo) {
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
        next: input.changeTo,
        confirm: input.changeTo,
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

function authHeaders(session: ReadySession): HeadersInit {
  return {
    "content-type": "application/json",
    origin,
    cookie: `__Host-erp_session=${session.sessionId}`,
    "x-csrf-token": session.csrfToken,
  };
}

async function activatePartners(session: ReadySession): Promise<void> {
  const response = await modulesPatch(
    new Request(`https://localhost/api/t/${session.tenantId}/modules`, {
      method: "PATCH",
      headers: authHeaders(session),
      body: JSON.stringify({ moduleKey: "partners", status: "activo" }),
    }),
    { params: Promise.resolve({ tenantId: session.tenantId }) },
  );
  expect(response.status).toBe(200);
}

describe("terceros", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  let adminA: ReadySession;
  let adminB: ReadySession;
  let captura: ReadySession;
  let caller: ReadySession;

  beforeAll(async () => {
    adminA = await createReadyAdmin("PTA", "adminpta");
    adminB = await createReadyAdmin("PTB", "adminptb");
    await activatePartners(adminA);
    await activatePartners(adminB);

    const roles = await sqlMigrator<{ id: string }[]>`
      select id from roles where tenant_id = ${adminA.tenantId}::uuid and code = 'captura'
    `;
    const capturaRoleId = roles[0]?.id ?? "";
    const createdCaptura = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          login: "capturapta",
          displayName: "Captura PTA",
          roleIds: [capturaRoleId],
          branchIds: [adminA.branchId],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const capturaBody = (await createdCaptura.json()) as {
      user: { id: string };
      temporaryPassword: string;
    };
    const capturaSession = await loginAndMaybeChange({
      rfc: adminA.rfc,
      login: "capturapta",
      password: capturaBody.temporaryPassword,
      tenantId: adminA.tenantId,
      changeTo: "nueva-clave-12",
    });
    captura = {
      tenantId: adminA.tenantId,
      userId: capturaBody.user.id,
      branchId: adminA.branchId,
      sessionId: capturaSession.sessionId,
      csrfToken: capturaSession.csrfToken,
      rfc: adminA.rfc,
    };

    const roleResponse = await roleCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/roles`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          code: "consulta_ext",
          name: "Consulta externa",
          permissionCodes: ["core.session.use"],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(roleResponse.status).toBe(200);
    const roleBody = (await roleResponse.json()) as { id: string };
    const createdCaller = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          login: "callerpta",
          displayName: "Caller PTA",
          roleIds: [roleBody.id],
          branchIds: [adminA.branchId],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const callerBody = (await createdCaller.json()) as {
      user: { id: string };
      temporaryPassword: string;
    };
    const callerSession = await loginAndMaybeChange({
      rfc: adminA.rfc,
      login: "callerpta",
      password: callerBody.temporaryPassword,
      tenantId: adminA.tenantId,
      changeTo: "nueva-clave-12",
    });
    caller = {
      tenantId: adminA.tenantId,
      userId: callerBody.user.id,
      branchId: adminA.branchId,
      sessionId: callerSession.sessionId,
      csrfToken: callerSession.csrfToken,
      rfc: adminA.rfc,
    };
  });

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

  it("FORCE ROW LEVEL SECURITY está activo en parties", async () => {
    const rows = await sqlApp<{ relforcerowsecurity: boolean; relrowsecurity: boolean }[]>`
      select relrowsecurity, relforcerowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'parties'
    `;
    expect(rows[0]?.relrowsecurity).toBe(true);
    expect(rows[0]?.relforcerowsecurity).toBe(true);
  });

  it("cubre alta, RFC genérico, confirmación, corrección, descarte y anulación", async () => {
    const capturedRfc = partyRfc("PTA", "AB1");
    const created = await partiesPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          displayName: "Cliente Capturado",
          personType: "moral",
          origin: "nacional",
          rfc: capturedRfc.toLowerCase(),
          street: "Reforma",
          email: "cliente@example.com",
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(created.status).toBe(200);
    const createdBody = (await created.json()) as {
      id: string;
      rfc: string;
      status: string;
      street: string | null;
      email: string | null;
      origin: string;
    };
    expect(createdBody.rfc).toBe(capturedRfc);
    expect(createdBody.status).toBe("borrador");
    expect(createdBody.origin).toBe("nacional");
    expect(createdBody.street).toBe("Reforma");
    expect(createdBody.email).toBe("cliente@example.com");

    const national = await partiesPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          displayName: "Ocasional Nacional",
          personType: "fisica",
          origin: "nacional",
          rfc: null,
          genericOrigin: "nacional",
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(national.status).toBe(200);
    const nationalBody = (await national.json()) as { rfc: string; genericRfc: boolean };
    expect(nationalBody.rfc).toBe("XAXX010101000");
    expect(nationalBody.genericRfc).toBe(true);

    const foreign = await partiesPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          displayName: "Ocasional Extranjero",
          personType: "moral",
          origin: "extranjero",
          genericOrigin: "extranjero",
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(foreign.status).toBe(200);
    expect(((await foreign.json()) as { rfc: string }).rfc).toBe("XEXX010101000");

    const foreignAgain = await partiesPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          displayName: "Otro Extranjero",
          personType: "fisica",
          origin: "extranjero",
          genericOrigin: "extranjero",
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(foreignAgain.status).toBe(200);

    const duplicate = await partiesPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          displayName: "Duplicado",
          personType: "moral",
          origin: "nacional",
          rfc: capturedRfc,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(duplicate.status).toBe(409);

    const empty = await partiesPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          displayName: "Sin RFC",
          personType: "moral",
          origin: "nacional",
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(empty.status).toBe(400);

    const confirmDenied = await confirmPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties/${createdBody.id}/confirm`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({ clientOperationId: uuidv7() }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: createdBody.id }) },
    );
    expect(confirmDenied.status).toBe(403);

    const confirmId = uuidv7();
    const confirmed = await confirmPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties/${createdBody.id}/confirm`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ clientOperationId: confirmId }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: createdBody.id }) },
    );
    expect(confirmed.status).toBe(200);
    expect(((await confirmed.json()) as { status: string }).status).toBe("confirmado");

    const capturaEdit = await partyPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties/${createdBody.id}`, {
        method: "PATCH",
        headers: authHeaders(captura),
        body: JSON.stringify({ displayName: "Captura no edita confirmado" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: createdBody.id }) },
    );
    expect(capturaEdit.status).toBe(403);

    const edited = await partyPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties/${createdBody.id}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          displayName: "Cliente Editado",
          street: "Juárez",
          phone: "5550001111",
          whatsapp: "5550002222",
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: createdBody.id }) },
    );
    expect(edited.status).toBe(200);
    const editedBody = (await edited.json()) as {
      displayName: string;
      street: string | null;
      phone: string | null;
      whatsapp: string | null;
      status: string;
    };
    expect(editedBody.status).toBe("confirmado");
    expect(editedBody.displayName).toBe("Cliente Editado");
    expect(editedBody.street).toBe("Juárez");
    expect(editedBody.phone).toBe("5550001111");
    expect(editedBody.whatsapp).toBe("5550002222");

    const replay = await confirmPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties/${createdBody.id}/confirm`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ clientOperationId: confirmId }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: createdBody.id }) },
    );
    expect(replay.status).toBe(200);

    const publicParty = await runInTenantTx(
      {
        requestId: uuidv7(),
        userId: caller.userId,
        tenantId: caller.tenantId,
        permission: "core.session.use",
      },
      "core.session.use",
      (tx, context) => PartnersService.getActiveParty(tx, context, createdBody.id),
    );
    expect(publicParty.id).toBe(createdBody.id);
    expect(publicParty.rfc).toBe(capturedRfc);

    const listDenied = await partiesGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties`, {
        headers: { cookie: `__Host-erp_session=${caller.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(listDenied.status).toBe(403);

    const correctedRfc = partyRfc("PTA", "CD2");
    const corrected = await rfcPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties/${createdBody.id}/rfc`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ rfc: correctedRfc }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: createdBody.id }) },
    );
    expect(corrected.status).toBe(200);
    expect(((await corrected.json()) as { rfc: string }).rfc).toBe(correctedRfc);

    const audit = await auditGet(
      new Request(
        `https://localhost/api/t/${adminA.tenantId}/audit-logs?entity=party&action=party.rfc_corrected`,
        { headers: { cookie: `__Host-erp_session=${adminA.sessionId}` } },
      ),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(audit.status).toBe(200);
    const auditBody = (await audit.json()) as {
      items: Array<{ action: string; metadata: { previousRfc?: string; rfc?: string } | null }>;
    };
    expect(auditBody.items.some((item) => item.action === "party.rfc_corrected")).toBe(true);

    const draft = await partiesPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          displayName: "Para descartar",
          personType: "moral",
          origin: "nacional",
          rfc: partyRfc("PTA", "EF3"),
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const draftBody = (await draft.json()) as { id: string };
    const discarded = await discardPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties/${draftBody.id}/discard`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ clientOperationId: uuidv7() }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: draftBody.id }) },
    );
    expect(discarded.status).toBe(200);
    const reopen = await partyPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties/${draftBody.id}`, {
        method: "PATCH",
        headers: authHeaders(captura),
        body: JSON.stringify({ displayName: "Reabrir" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: draftBody.id }) },
    );
    expect(reopen.status).toBe(409);

    const voided = await voidPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties/${createdBody.id}/void`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ clientOperationId: uuidv7(), reason: "Cierre de prueba" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: createdBody.id }) },
    );
    expect(voided.status).toBe(200);

    await expect(
      runInTenantTx(
        {
          requestId: uuidv7(),
          userId: caller.userId,
          tenantId: caller.tenantId,
          permission: "core.session.use",
        },
        "core.session.use",
        (tx, context) => PartnersService.getActiveParty(tx, context, createdBody.id),
      ),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      runInTenantTx(
        {
          requestId: uuidv7(),
          userId: caller.userId,
          tenantId: caller.tenantId,
          permission: "core.session.use",
        },
        "core.session.use",
        (tx, context) => PartnersService.getActiveParty(tx, context, draftBody.id),
      ),
    ).rejects.toMatchObject({ status: 404 });

    const stillThere = await sqlMigrator<{ status: string }[]>`
      select status from parties where id = ${createdBody.id}::uuid
    `;
    expect(stillThere[0]?.status).toBe("anulado");
  });

  it("bloquea sin permiso, otra empresa y pestaña ajena", async () => {
    const created = await partiesPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          displayName: "Aislado",
          personType: "moral",
          origin: "nacional",
          rfc: partyRfc("PTA", "GH4"),
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const body = (await created.json()) as { id: string };

    const otherCompany = await partyGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/parties/${body.id}`, {
        headers: { cookie: `__Host-erp_session=${adminB.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId, id: body.id }) },
    );
    expect(otherCompany.status).toBe(404);

    const foreignTab = await partiesGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/parties`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId }) },
    );
    expect(foreignTab.status).toBe(403);

    await sqlApp.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${adminA.userId}, true)`;
      await tx`select set_config('app.tenant_id', ${adminA.tenantId}, true)`;
      const rows = await tx<{ tenant_id: string }[]>`select tenant_id from parties`;
      expect(rows.every((row) => row.tenant_id === adminA.tenantId)).toBe(true);
    });
  });
});
