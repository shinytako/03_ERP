import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as downloadGet } from "@/app/api/t/[tenantId]/imports/[id]/route";
import { POST as importsPost } from "@/app/api/t/[tenantId]/imports/route";
import { GET as templateGet } from "@/app/api/t/[tenantId]/imports/templates/route";
import { GET as partiesGet } from "@/app/api/t/[tenantId]/parties/route";
import { GET as catalogGet } from "@/app/api/t/[tenantId]/catalog/route";
import { PATCH as unitPatch } from "@/app/api/t/[tenantId]/catalog/units/[id]/route";
import { GET as unitsGet, POST as unitsPost } from "@/app/api/t/[tenantId]/catalog/units/route";
import { PATCH as modulesPatch } from "@/app/api/t/[tenantId]/modules/route";
import { POST as userCreatePost } from "@/app/api/t/[tenantId]/users/route";
import { POST as loginPost } from "@/app/api/login/route";
import { POST as passwordPost } from "@/app/api/t/[tenantId]/password/change/route";
import { issueLoginCsrfToken } from "@/core/auth/csrf";
import { closeValkey } from "@/core/auth/valkey";
import { createTenantWithAdmin } from "@/core/bootstrap/create-tenant";
import { closeDb } from "@/core/db/client";
import { handleRoute } from "@/core/http/handler";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { IMPORT_MAX_COMPRESSED_BYTES, IMPORT_MAX_DATA_ROWS } from "@/core/import/limits";
import { activeImportWorkers, runImportWorker } from "@/core/import/run-worker";
import { buildXlsx, buildZip } from "@/core/import/xlsx-write";
import { inspectXlsxZip } from "@/core/import/zip-inspect";
import { uuidv7 } from "@/core/ids";
import { appSql, migratorSql } from "@/core/test/db";
import { testRfc } from "@/core/test/rfc";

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
}): Promise<{ sessionId: string; csrfToken: string }> {
  const csrf = issueLoginCsrfToken();
  const loginResponse = await loginPost(
    new Request("https://localhost/api/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: `__Host-erp_login_csrf=${csrf}`,
        "x-real-ip": "10.10.10.60",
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

function jsonHeaders(session: ReadySession): HeadersInit {
  return {
    "content-type": "application/json",
    origin,
    cookie: `__Host-erp_session=${session.sessionId}`,
    "x-csrf-token": session.csrfToken,
  };
}

function uploadHeaders(session: ReadySession): HeadersInit {
  return {
    origin,
    cookie: `__Host-erp_session=${session.sessionId}`,
    "x-csrf-token": session.csrfToken,
  };
}

async function activate(session: ReadySession, moduleKey: "partners" | "catalog"): Promise<void> {
  const response = await modulesPatch(
    new Request(`https://localhost/api/t/${session.tenantId}/modules`, {
      method: "PATCH",
      headers: jsonHeaders(session),
      body: JSON.stringify({ moduleKey, status: "activo" }),
    }),
    { params: Promise.resolve({ tenantId: session.tenantId }) },
  );
  expect(response.status).toBe(200);
}

const PARTNER_HEADERS = [
  "RFC",
  "Nombre",
  "Tipo de persona",
  "Tipo",
  "Calle",
  "Número exterior",
  "Número interior",
  "Colonia",
  "Municipio",
  "Estado",
  "País",
  "CP",
  "Email",
  "Teléfono",
  "WhatsApp",
];

function partnerRow(
  rfc: string,
  name: string,
  personType: string,
  origin: string,
  extra: Array<string | number | null> = [],
): Array<string | number | null> {
  return [rfc, name, personType, origin, ...extra];
}

function partnersBytes(rows: Array<Array<string | number | null>>): Buffer {
  return buildXlsx({
    rows: [PARTNER_HEADERS, ...rows],
  });
}

function partnersFile(rows: Array<Array<string | number | null>>, name = "terceros.xlsx"): File {
  return partnersFileFromBytes(partnersBytes(rows), name);
}

function partnersFileFromBytes(bytes: Buffer, name = "terceros.xlsx"): File {
  return new File([new Uint8Array(bytes)], name, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function catalogFile(rows: Array<Array<string | number | null>>, name = "catalogo.xlsx"): File {
  const bytes = buildXlsx({
    rows: [["SKU", "Nombre", "Tipo", "Código de unidad", "Lote", "Código de clasificación"], ...rows],
  });
  return new File([new Uint8Array(bytes)], name, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

async function postImport(
  session: ReadySession,
  moduleKey: string,
  file: File,
  clientOperationId: string,
  tenantId = session.tenantId,
) {
  const body = new FormData();
  body.set("moduleKey", moduleKey);
  body.set("clientOperationId", clientOperationId);
  body.set("file", file);
  return importsPost(
    new Request(`https://localhost/api/t/${tenantId}/imports`, {
      method: "POST",
      headers: uploadHeaders(session),
      body,
    }),
    { params: Promise.resolve({ tenantId }) },
  );
}

describe("importación xlsx", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  let adminA: ReadySession;
  let adminB: ReadySession;
  let adminA2: ReadySession;
  let captura: ReadySession;

  beforeAll(async () => {
    adminA = await createReadyAdmin("IMA", "adminima");
    adminB = await createReadyAdmin("IMB", "adminimb");
    await activate(adminA, "partners");
    await activate(adminA, "catalog");
    await activate(adminB, "partners");
    await activate(adminB, "catalog");

    const roles = await sqlMigrator<{ id: string }[]>`
      select id from roles where tenant_id = ${adminA.tenantId}::uuid and code = 'captura'
    `;
    const created = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: jsonHeaders(adminA),
        body: JSON.stringify({
          login: "capturaima",
          displayName: "Captura IMA",
          roleIds: [roles[0]?.id ?? ""],
          branchIds: [adminA.branchId],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const body = (await created.json()) as { temporaryPassword: string };
    const session = await loginAndMaybeChange({
      rfc: adminA.rfc,
      login: "capturaima",
      password: body.temporaryPassword,
      tenantId: adminA.tenantId,
      changeTo: "nueva-clave-12",
    });
    captura = {
      tenantId: adminA.tenantId,
      userId: "",
      branchId: adminA.branchId,
      sessionId: session.sessionId,
      csrfToken: session.csrfToken,
      rfc: adminA.rfc,
    };

    const adminRoles = await sqlMigrator<{ id: string }[]>`
      select id from roles where tenant_id = ${adminA.tenantId}::uuid and code = 'company_admin'
    `;
    const secondAdmin = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: jsonHeaders(adminA),
        body: JSON.stringify({
          login: "adminima2",
          displayName: "Admin IMA 2",
          roleIds: [adminRoles[0]?.id ?? ""],
          branchIds: [adminA.branchId],
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const secondBody = (await secondAdmin.json()) as {
      temporaryPassword: string;
      user: { id: string };
    };
    const secondSession = await loginAndMaybeChange({
      rfc: adminA.rfc,
      login: "adminima2",
      password: secondBody.temporaryPassword,
      tenantId: adminA.tenantId,
      changeTo: "nueva-clave-12",
    });
    adminA2 = {
      tenantId: adminA.tenantId,
      userId: secondBody.user.id,
      branchId: adminA.branchId,
      sessionId: secondSession.sessionId,
      csrfToken: secondSession.csrfToken,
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

  it("lee celdas numéricas como texto y rechaza xls, zip bomb, macros y vínculos", async () => {
    const numeric = buildXlsx({
      rows: [
        ["SKU", "Nombre", "Tipo", "Código de unidad", "Lote", "Código de clasificación"],
        [1001, "Tornillo", "Producto", "PZA", "No", "GEN"],
      ],
    });
    const parsed = await runImportWorker(numeric);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.dataSheet.rows[1]?.[0]).toBe("1001");
    }

    const xls = await postImport(
      adminA,
      "partners",
      new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0x00])], "viejo.xls"),
      uuidv7(),
    );
    expect(xls.status).toBe(400);

    const hugeBytes = new Uint8Array(IMPORT_MAX_COMPRESSED_BYTES + 1);
    hugeBytes[0] = 0x50;
    hugeBytes[1] = 0x4b;
    const huge = await postImport(
      adminA,
      "partners",
      new File([hugeBytes], "grande.xlsx"),
      uuidv7(),
    );
    expect(huge.status).toBe(400);
    const hugeBody = (await huge.json()) as { error: { message: string } };
    expect(hugeBody.error.message).toContain("tamaño máximo");

    const bomb = buildZip([
      { name: "[Content_Types].xml", data: Buffer.from("<Types/>") },
      { name: "xl/workbook.xml", data: Buffer.from("<workbook/>") },
      { name: "xl/bomb.bin", data: Buffer.alloc(200_000, 0), method: 8 },
    ]);
    const bombErrors = await inspectXlsxZip(bomb);
    expect(bombErrors.some((error) => error.code === "zip_bomb")).toBe(true);
    const bombHttp = await postImport(
      adminA,
      "partners",
      new File([new Uint8Array(bomb)], "bomba.xlsx"),
      uuidv7(),
    );
    expect(bombHttp.status).toBe(400);

    const macros = buildXlsx({
      rows: [["Nombre o razón social", "Tipo de persona", "RFC"]],
      extraParts: [{ name: "xl/vbaProject.bin", data: Buffer.from("macro") }],
    });
    expect((await inspectXlsxZip(macros)).some((error) => error.code === "macros")).toBe(true);
    const macrosHttp = await postImport(
      adminA,
      "partners",
      new File([new Uint8Array(macros)], "macros.xlsx"),
      uuidv7(),
    );
    expect(macrosHttp.status).toBe(400);

    const links = buildXlsx({
      rows: [["Nombre o razón social", "Tipo de persona", "RFC"]],
      extraParts: [{ name: "xl/externalLinks/externalLink1.xml", data: Buffer.from("<x/>") }],
    });
    expect((await inspectXlsxZip(links)).some((error) => error.code === "external_links")).toBe(true);
    const linksHttp = await postImport(
      adminA,
      "partners",
      new File([new Uint8Array(links)], "vinculos.xlsx"),
      uuidv7(),
    );
    expect(linksHttp.status).toBe(400);

    const tooMany = await postImport(
      adminA,
      "partners",
      partnersFile(
        Array.from({ length: IMPORT_MAX_DATA_ROWS + 1 }, (_, index) =>
          partnerRow("XAXX010101000", `Persona ${index}`, "Física", "Nacional"),
        ),
      ),
      uuidv7(),
    );
    expect(tooMany.status).toBe(400);
  });

  it("parsea fuera del hilo principal y respeta el tope de workers", async () => {
    const bytes = buildXlsx({
      rows: [
        ["Nombre o razón social", "Tipo de persona", "RFC"],
        ...Array.from({ length: 400 }, (_, index) => [
          `Persona ${index}`,
          "Física",
          `XAXX010101000`,
        ]),
      ],
    });
    const first = runImportWorker(bytes, { hangForTest: true });
    const second = runImportWorker(bytes, { hangForTest: true });
    const started = Date.now();
    while (activeImportWorkers() < 2 && Date.now() - started < 2000) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(activeImportWorkers()).toBe(2);
    await expect(runImportWorker(bytes)).rejects.toMatchObject({ status: 503 });
    await expect(first).rejects.toMatchObject({ status: 400 });
    await expect(second).rejects.toMatchObject({ status: 400 });
    const parsed = await runImportWorker(bytes);
    expect(parsed.ok).toBe(true);
  }, 45_000);

  it("el worker vence a los 30 segundos y se termina", async () => {
    await expect(runImportWorker(Buffer.from("PK"), { hangForTest: true })).rejects.toMatchObject({
      status: 400,
    });
  }, 45_000);

  it("un archivo limpio de terceros deja confirmados y el reintento no duplica", async () => {
    const operation = uuidv7();
    const bytes = partnersBytes([
      partnerRow("CLI010101AA1", "Cliente Uno", "Moral", "Nacional", ["Reforma"]),
      partnerRow("XAXX010101000", "Ocasional A", "Física", "Nacional"),
      partnerRow("XAXX010101000", "Ocasional B", "Física", "Nacional"),
    ]);
    const first = await postImport(adminA, "partners", partnersFileFromBytes(bytes), operation);
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as { rowCount: number; importId: string };
    expect(firstBody.rowCount).toBe(3);

    const retry = await postImport(adminA, "partners", partnersFileFromBytes(bytes), operation);
    expect(retry.status).toBe(200);

    const listed = await partiesGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/parties`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const listedBody = (await listed.json()) as {
      items: Array<{ rfc: string; status: string; rfcSource?: string; genericRfc?: boolean }>;
    };
    expect(listedBody.items.filter((item) => item.rfc === "CLI010101AA1")).toHaveLength(1);
    expect(listedBody.items.filter((item) => item.status === "confirmado").length).toBeGreaterThanOrEqual(3);
    expect(
      listedBody.items.filter((item) => item.rfc === "XAXX010101000" && item.genericRfc).length,
    ).toBeGreaterThanOrEqual(2);

    const download = await downloadGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/imports/${firstBody.importId}`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: firstBody.importId }) },
    );
    expect(download.status).toBe(200);

    const foreign = await downloadGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/imports/${firstBody.importId}`, {
        headers: { cookie: `__Host-erp_session=${adminB.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId, id: firstBody.importId }) },
    );
    expect(foreign.status).toBe(404);
  });

  it("terceros: sin RFC o RFC duplicado rechaza el archivo completo", async () => {
    const before = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from parties where tenant_id = ${adminA.tenantId}::uuid
    `;
    const missing = await postImport(
      adminA,
      "partners",
      partnersFile([partnerRow("", "Sin RFC", "Moral", "Nacional")]),
      uuidv7(),
    );
    expect(missing.status).toBe(400);
    const missingBody = (await missing.json()) as { report: { errors: unknown[] } };
    expect(missingBody.report.errors.length).toBeGreaterThan(0);

    const duplicate = await postImport(
      adminA,
      "partners",
      partnersFile([
        partnerRow("DUP010101AA1", "Uno", "Moral", "Nacional"),
        partnerRow("DUP010101AA1", "Dos", "Moral", "Nacional"),
      ]),
      uuidv7(),
    );
    expect(duplicate.status).toBe(400);

    const existing = await postImport(
      adminA,
      "partners",
      partnersFile([partnerRow("CLI010101AA1", "Ya existe", "Moral", "Nacional")]),
      uuidv7(),
    );
    expect(existing.status).toBe(400);

    const after = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from parties where tenant_id = ${adminA.tenantId}::uuid
    `;
    expect(after[0]?.count).toBe(before[0]?.count);
  });

  it("catálogo: archivo limpio confirma y errores de SKU, unidad o lote rechazan", async () => {
    const operation = uuidv7();
    const rows = [
      ["SKU-IMP-1", "Tornillo", "Producto", "PZA", "No", "GEN"],
      ["SKU-IMP-2", "Consulta", "Servicio", "SERV", "No", "GEN"],
    ];
    const clean = await postImport(adminA, "catalog", catalogFile(rows), operation);
    expect(clean.status).toBe(200);
    const retry = await postImport(adminA, "catalog", catalogFile(rows), operation);
    expect(retry.status).toBe(200);

    const listed = await catalogGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const listedBody = (await listed.json()) as { items: Array<{ sku: string; status: string }> };
    expect(listedBody.items.filter((item) => item.sku === "SKU-IMP-1")).toHaveLength(1);
    expect(listedBody.items.some((item) => item.sku === "SKU-IMP-1" && item.status === "confirmado")).toBe(
      true,
    );

    const createdUnit = await unitsPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/units`, {
        method: "POST",
        headers: jsonHeaders(adminA),
        body: JSON.stringify({ code: "TMP", name: "Temporal" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(createdUnit.status).toBe(200);
    const unitsListed = await unitsGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/units`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const unitsBody = (await unitsListed.json()) as { items: Array<{ id: string; code: string }> };
    const tmp = unitsBody.items.find((item) => item.code === "TMP");
    expect(tmp?.id).toBeTruthy();
    const inactivated = await unitPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/units/${tmp?.id}`, {
        method: "PATCH",
        headers: jsonHeaders(adminA),
        body: JSON.stringify({ status: "inactiva" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: tmp?.id ?? "" }) },
    );
    expect(inactivated.status).toBe(200);

    const before = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from catalog_items where tenant_id = ${adminA.tenantId}::uuid
    `;
    for (const rows of [
      [["", "Sin SKU", "Producto", "PZA", "No", "GEN"]],
      [
        ["SKU-DUP", "Uno", "Producto", "PZA", "No", "GEN"],
        ["SKU-DUP", "Dos", "Producto", "PZA", "No", "GEN"],
      ],
      [["SKU-NOUN", "X", "Producto", "NOEXISTE", "No", "GEN"]],
      [["SKU-INA", "Z", "Producto", "TMP", "No", "GEN"]],
      [["SKU-SERV", "Y", "Servicio", "SERV", "Sí", "GEN"]],
      [["SKU-NOCL", "W", "Producto", "PZA", "No", "NOEXISTE"]],
    ] as Array<Array<Array<string>>>) {
      const rejected = await postImport(adminA, "catalog", catalogFile(rows), uuidv7());
      expect(rejected.status).toBe(400);
    }
    const after = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from catalog_items where tenant_id = ${adminA.tenantId}::uuid
    `;
    expect(after[0]?.count).toBe(before[0]?.count);
  });

  it("sin permiso, otra empresa y pestaña ajena quedan bloqueadas", async () => {
    const denied = await postImport(
      captura,
      "partners",
      partnersFile([partnerRow("CAP010101AA1", "Captura", "Moral", "Nacional")]),
      uuidv7(),
    );
    expect(denied.status).toBe(403);

    const other = await postImport(
      adminB,
      "partners",
      partnersFile([partnerRow("AJE010101AA1", "Ajeno", "Moral", "Nacional")]),
      uuidv7(),
      adminA.tenantId,
    );
    expect(other.status).toBe(403);

    const tab = await partiesGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/parties`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId }) },
    );
    expect(tab.status).toBe(403);
  });

  it("idempotencia de importación: en curso, contenido distinto y otro usuario", async () => {
    const operation = uuidv7();
    const context = {
      requestId: uuidv7(),
      userId: adminA.userId,
      tenantId: adminA.tenantId,
      permission: "partners.parties.import",
    };
    let releaseFirst: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const first = runIdempotentTenantTx(context, "partners.parties.import", {
      clientOperationId: operation,
      payload: { hold: true },
      payloadHash: "b".repeat(64),
      lease: "import",
      prepare: async () => {
        await gate;
        return { ok: true };
      },
      execute: async () => ({ ok: true }),
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    const second = await handleRoute(
      new Request("https://localhost/api/t/demo", { method: "POST" }),
      async () => {
        await runIdempotentTenantTx(context, "partners.parties.import", {
          clientOperationId: operation,
          payload: { hold: true },
          payloadHash: "b".repeat(64),
          lease: "import",
          execute: async () => ({ ok: true }),
        });
        return new Response("no");
      },
    );
    expect(second.status).toBe(409);
    expect(second.headers.get("Retry-After")).toBe("1");
    const secondBody = (await second.json()) as { error: { code: string } };
    expect(secondBody.error.code).toBe("idempotency_in_progress");
    releaseFirst?.();
    await first;

    const conflict = await handleRoute(
      new Request("https://localhost/api/t/demo", { method: "POST" }),
      async () => {
        await runIdempotentTenantTx(context, "partners.parties.import", {
          clientOperationId: operation,
          payload: { hold: false },
          payloadHash: "c".repeat(64),
          lease: "import",
          execute: async () => ({ ok: true }),
        });
        return new Response("no");
      },
    );
    expect(conflict.status).toBe(409);
    const conflictBody = (await conflict.json()) as { error: { code: string } };
    expect(conflictBody.error.code).toBe("idempotency_conflict");

    const otherUser = await handleRoute(
      new Request("https://localhost/api/t/demo", { method: "POST" }),
      async () => {
        await runIdempotentTenantTx(
          { ...context, userId: adminA2.userId, tenantId: adminA.tenantId },
          "partners.parties.import",
          {
            clientOperationId: operation,
            payload: { hold: true },
            payloadHash: "b".repeat(64),
            lease: "import",
            execute: async () => ({ ok: true }),
          },
        );
        return new Response("no");
      },
    );
    expect(otherUser.status).toBe(409);
  });

  it("descarga la plantilla oficial de terceros", async () => {
    const response = await templateGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/imports/templates?moduleKey=partners`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(response.status).toBe(200);
  });
});
