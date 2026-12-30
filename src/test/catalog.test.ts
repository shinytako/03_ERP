import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as auditGet } from "@/app/api/t/[tenantId]/audit-logs/route";
import { PATCH as modulesPatch } from "@/app/api/t/[tenantId]/modules/route";
import { POST as confirmPost } from "@/app/api/t/[tenantId]/catalog/[id]/confirm/route";
import { POST as discardPost } from "@/app/api/t/[tenantId]/catalog/[id]/discard/route";
import { POST as voidPost } from "@/app/api/t/[tenantId]/catalog/[id]/void/route";
import { GET as itemGet, PATCH as itemPatch } from "@/app/api/t/[tenantId]/catalog/[id]/route";
import { GET as catalogGet, POST as catalogPost } from "@/app/api/t/[tenantId]/catalog/route";
import { PATCH as classificationPatch } from "@/app/api/t/[tenantId]/catalog/classifications/[id]/route";
import {
  GET as classificationsGet,
  POST as classificationsPost,
} from "@/app/api/t/[tenantId]/catalog/classifications/route";
import { PATCH as unitPatch } from "@/app/api/t/[tenantId]/catalog/units/[id]/route";
import { GET as unitsGet, POST as unitsPost } from "@/app/api/t/[tenantId]/catalog/units/route";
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
import { CatalogService } from "@/modules/catalog/public";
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

type UnitItem = { id: string; code: string; name: string; status: string };
type ClassificationItem = {
  id: string;
  code: string;
  name: string;
  manufacturable: boolean;
  status: string;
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
        "x-real-ip": "10.10.10.50",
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

async function activateCatalog(session: ReadySession): Promise<void> {
  const response = await modulesPatch(
    new Request(`https://localhost/api/t/${session.tenantId}/modules`, {
      method: "PATCH",
      headers: authHeaders(session),
      body: JSON.stringify({ moduleKey: "catalog", status: "activo" }),
    }),
    { params: Promise.resolve({ tenantId: session.tenantId }) },
  );
  expect(response.status).toBe(200);
}

async function deactivateCatalog(session: ReadySession): Promise<void> {
  const response = await modulesPatch(
    new Request(`https://localhost/api/t/${session.tenantId}/modules`, {
      method: "PATCH",
      headers: authHeaders(session),
      body: JSON.stringify({ moduleKey: "catalog", status: "inactivo" }),
    }),
    { params: Promise.resolve({ tenantId: session.tenantId }) },
  );
  expect(response.status).toBe(200);
}

async function listUnits(session: ReadySession): Promise<UnitItem[]> {
  const response = await unitsGet(
    new Request(`https://localhost/api/t/${session.tenantId}/catalog/units`, {
      headers: { cookie: `__Host-erp_session=${session.sessionId}` },
    }),
    { params: Promise.resolve({ tenantId: session.tenantId }) },
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { items: UnitItem[] }).items;
}

function unitId(units: UnitItem[], code: string): string {
  const found = units.find((unit) => unit.code === code);
  expect(found).toBeTruthy();
  return found?.id ?? "";
}

async function listClassifications(session: ReadySession): Promise<ClassificationItem[]> {
  const response = await classificationsGet(
    new Request(`https://localhost/api/t/${session.tenantId}/catalog/classifications`, {
      headers: { cookie: `__Host-erp_session=${session.sessionId}` },
    }),
    { params: Promise.resolve({ tenantId: session.tenantId }) },
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { items: ClassificationItem[] }).items;
}

function classificationId(items: ClassificationItem[], code: string): string {
  const found = items.find((item) => item.code === code);
  expect(found).toBeTruthy();
  return found?.id ?? "";
}

describe("catálogo", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  let adminA: ReadySession;
  let adminB: ReadySession;
  let captura: ReadySession;
  let caller: ReadySession;
  let unitsA: UnitItem[] = [];
  let classificationsA: ClassificationItem[] = [];

  beforeAll(async () => {
    adminA = await createReadyAdmin("CTA", "admincta");
    adminB = await createReadyAdmin("CTB", "adminctb");
    await activateCatalog(adminA);
    await activateCatalog(adminB);
    unitsA = await listUnits(adminA);
    classificationsA = await listClassifications(adminA);

    const roles = await sqlMigrator<{ id: string }[]>`
      select id from roles where tenant_id = ${adminA.tenantId}::uuid and code = 'captura'
    `;
    const capturaRoleId = roles[0]?.id ?? "";
    const createdCaptura = await userCreatePost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/users`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          login: "capturacta",
          displayName: "Captura CTA",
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
      login: "capturacta",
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
          code: "consulta_cat",
          name: "Consulta catálogo",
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
          login: "callercta",
          displayName: "Caller CTA",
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
      login: "callercta",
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

  it("FORCE ROW LEVEL SECURITY está activo en catalog_items, catalog_units y catalog_classifications", async () => {
    const rows = await sqlApp<{ relname: string; relforcerowsecurity: boolean; relrowsecurity: boolean }[]>`
      select c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname in ('catalog_items', 'catalog_units', 'catalog_classifications')
    `;
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }
  });

  it("al activar Productos/Servicios siembra unidades y GEN; reactivar no duplica", async () => {
    const first = await listUnits(adminA);
    expect(first.map((unit) => unit.code).sort()).toEqual(["KG", "LT", "PZA", "SERV"]);
    expect(first.every((unit) => unit.status === "activa")).toBe(true);
    const firstClassifications = await listClassifications(adminA);
    expect(firstClassifications.map((item) => item.code)).toEqual(["GEN"]);
    expect(firstClassifications[0]?.manufacturable).toBe(true);
    await deactivateCatalog(adminA);
    await activateCatalog(adminA);
    const second = await listUnits(adminA);
    expect(second).toHaveLength(4);
    expect(second.map((unit) => unit.code).sort()).toEqual(["KG", "LT", "PZA", "SERV"]);
    const secondClassifications = await listClassifications(adminA);
    expect(secondClassifications).toHaveLength(1);
    expect(secondClassifications[0]?.code).toBe("GEN");
    unitsA = second;
    classificationsA = secondClassifications;
  });

  it("cubre alta, rechazo de servicio con lote, confirmación, corrección, descarte y anulación", async () => {
    const pza = unitId(unitsA, "PZA");
    const kg = unitId(unitsA, "KG");
    const serv = unitId(unitsA, "SERV");
    const gen = classificationId(classificationsA, "GEN");

    const withLot = await catalogPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          sku: " prod-lote ",
          name: "Producto con lote",
          itemType: "producto",
          unitId: pza,
          lotTracked: true,
          classificationId: gen,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(withLot.status).toBe(200);
    const withLotBody = (await withLot.json()) as { id: string; sku: string; status: string; lotTracked: boolean };
    expect(withLotBody.sku).toBe("PROD-LOTE");
    expect(withLotBody.lotTracked).toBe(true);
    expect(withLotBody.status).toBe("borrador");

    const noLot = await catalogPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          sku: "PROD-SIN",
          name: "Producto sin lote",
          itemType: "producto",
          unitId: kg,
          lotTracked: false,
          classificationId: gen,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(noLot.status).toBe(200);

    const service = await catalogPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          sku: "SERV-1",
          name: "Servicio sin lote",
          itemType: "servicio",
          unitId: serv,
          lotTracked: false,
          classificationId: gen,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(service.status).toBe(200);
    const serviceBody = (await service.json()) as { id: string };

    const serviceLot = await catalogPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          sku: "SERV-LOTE",
          name: "Servicio con lote",
          itemType: "servicio",
          unitId: serv,
          lotTracked: true,
          classificationId: gen,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(serviceLot.status).toBe(400);

    const confirmDenied = await confirmPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}/confirm`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({ clientOperationId: uuidv7() }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(confirmDenied.status).toBe(403);

    const confirmId = uuidv7();
    const confirmed = await confirmPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}/confirm`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ clientOperationId: confirmId }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(confirmed.status).toBe(200);
    expect(((await confirmed.json()) as { status: string }).status).toBe("confirmado");

    const replay = await confirmPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}/confirm`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ clientOperationId: confirmId }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(replay.status).toBe(200);

    await expect(
      runInTenantTx(
        {
          requestId: uuidv7(),
          userId: caller.userId,
          tenantId: caller.tenantId,
          permission: "core.session.use",
        },
        "core.session.use",
        (tx, context) => CatalogService.getActiveItem(tx, context, withLotBody.id),
      ),
    ).resolves.toMatchObject({
      id: withLotBody.id,
      sku: "PROD-LOTE",
      inventoriable: true,
      lotTracked: true,
    });

    const publicItem = await runInTenantTx(
      {
        requestId: uuidv7(),
        userId: caller.userId,
        tenantId: caller.tenantId,
        permission: "core.session.use",
      },
      "core.session.use",
      (tx, context) => CatalogService.getActiveItem(tx, context, withLotBody.id),
    );
    expect(publicItem).not.toHaveProperty("cost");
    expect(publicItem).not.toHaveProperty("purchaseCost");

    const listDenied = await catalogGet(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        headers: { cookie: `__Host-erp_session=${caller.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(listDenied.status).toBe(403);

    const corrected = await itemPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ name: "Producto con lote corregido", unitId: kg }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(corrected.status).toBe(200);
    const correctedBody = (await corrected.json()) as { name: string; unitCode: string; sku: string };
    expect(correctedBody.name).toBe("Producto con lote corregido");
    expect(correctedBody.unitCode).toBe("KG");
    expect(correctedBody.sku).toBe("PROD-LOTE");

    const skuChange = await itemPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ sku: "OTRO-SKU", name: "Producto con lote corregido" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(skuChange.status).toBe(409);

    const typeChange = await itemPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ itemType: "servicio", name: "Producto con lote corregido" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(typeChange.status).toBe(409);

    const lotChange = await itemPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ lotTracked: false, name: "Producto con lote corregido" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(lotChange.status).toBe(409);

    const classificationChange = await itemPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ classificationId: gen, name: "Producto con lote corregido" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(classificationChange.status).toBe(200);

    const otherClassification = await classificationsPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/classifications`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ code: "INS", name: "Insumo", manufacturable: false }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(otherClassification.status).toBe(200);
    const ins = ((await otherClassification.json()) as { id: string }).id;
    const classificationLocked = await itemPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ classificationId: ins, name: "Producto con lote corregido" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(classificationLocked.status).toBe(409);

    const capturaCorrect = await itemPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}`, {
        method: "PATCH",
        headers: authHeaders(captura),
        body: JSON.stringify({ name: "Captura no corrige" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(capturaCorrect.status).toBe(403);

    const audit = await auditGet(
      new Request(
        `https://localhost/api/t/${adminA.tenantId}/audit-logs?entity=catalog_item&action=catalog_item.corrected`,
        { headers: { cookie: `__Host-erp_session=${adminA.sessionId}` } },
      ),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(audit.status).toBe(200);
    const auditBody = (await audit.json()) as {
      items: Array<{ action: string; metadata: { previousName?: string; name?: string } | null }>;
    };
    expect(auditBody.items.some((item) => item.action === "catalog_item.corrected")).toBe(true);

    const inactivateUsed = await unitPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/units/${kg}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ status: "inactiva" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: kg }) },
    );
    expect(inactivateUsed.status).toBe(409);

    const draft = await catalogPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          sku: "PARA-DESCARTAR",
          name: "Para descartar",
          itemType: "producto",
          unitId: pza,
          lotTracked: false,
          classificationId: gen,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const draftBody = (await draft.json()) as { id: string };
    const discarded = await discardPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${draftBody.id}/discard`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ clientOperationId: uuidv7() }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: draftBody.id }) },
    );
    expect(discarded.status).toBe(200);
    const reopen = await itemPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${draftBody.id}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ name: "Reabrir" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: draftBody.id }) },
    );
    expect(reopen.status).toBe(409);

    const duplicateDiscarded = await catalogPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          sku: "PARA-DESCARTAR",
          name: "SKU de descartado",
          itemType: "producto",
          unitId: pza,
          lotTracked: false,
          classificationId: gen,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(duplicateDiscarded.status).toBe(409);

    const voided = await voidPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/${withLotBody.id}/void`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ clientOperationId: uuidv7(), reason: "Cierre de prueba" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: withLotBody.id }) },
    );
    expect(voided.status).toBe(200);

    const duplicateVoided = await catalogPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({
          sku: "PROD-LOTE",
          name: "SKU de anulado",
          itemType: "producto",
          unitId: pza,
          lotTracked: false,
          classificationId: gen,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(duplicateVoided.status).toBe(409);

    await expect(
      runInTenantTx(
        {
          requestId: uuidv7(),
          userId: caller.userId,
          tenantId: caller.tenantId,
          permission: "core.session.use",
        },
        "core.session.use",
        (tx, context) => CatalogService.getActiveItem(tx, context, withLotBody.id),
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
        (tx, context) => CatalogService.getActiveItem(tx, context, draftBody.id),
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
        (tx, context) => CatalogService.getActiveItem(tx, context, serviceBody.id),
      ),
    ).rejects.toMatchObject({ status: 404 });

    const stillVoided = await sqlMigrator<{ status: string }[]>`
      select status from catalog_items where id = ${withLotBody.id}::uuid
    `;
    expect(stillVoided[0]?.status).toBe("anulado");
    const stillDiscarded = await sqlMigrator<{ status: string }[]>`
      select status from catalog_items where id = ${draftBody.id}::uuid
    `;
    expect(stillDiscarded[0]?.status).toBe("descartado");
  });

  it("bloquea sin permiso, otra empresa, pestaña ajena y catalog.units.manage", async () => {
    const pza = unitId(await listUnits(adminA), "PZA");
    const gen = classificationId(await listClassifications(adminA), "GEN");
    const created = await catalogPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          sku: "AISLADO-1",
          name: "Aislado",
          itemType: "producto",
          unitId: pza,
          lotTracked: false,
          classificationId: gen,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    const body = (await created.json()) as { id: string };

    const otherCompany = await itemGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/catalog/${body.id}`, {
        headers: { cookie: `__Host-erp_session=${adminB.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId, id: body.id }) },
    );
    expect(otherCompany.status).toBe(404);

    const foreignTab = await catalogGet(
      new Request(`https://localhost/api/t/${adminB.tenantId}/catalog`, {
        headers: { cookie: `__Host-erp_session=${adminA.sessionId}` },
      }),
      { params: Promise.resolve({ tenantId: adminB.tenantId }) },
    );
    expect(foreignTab.status).toBe(403);

    const unitsDenied = await unitsPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/units`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({ code: "CJ", name: "Caja" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(unitsDenied.status).toBe(403);

    const unitPatchDenied = await unitPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/units/${pza}`, {
        method: "PATCH",
        headers: authHeaders(captura),
        body: JSON.stringify({ name: "Pieza captura" }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: pza }) },
    );
    expect(unitPatchDenied.status).toBe(403);

    await sqlApp.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${adminA.userId}, true)`;
      await tx`select set_config('app.tenant_id', ${adminA.tenantId}, true)`;
      const items = await tx<{ tenant_id: string }[]>`select tenant_id from catalog_items`;
      expect(items.every((row) => row.tenant_id === adminA.tenantId)).toBe(true);
      const units = await tx<{ tenant_id: string }[]>`select tenant_id from catalog_units`;
      expect(units.every((row) => row.tenant_id === adminA.tenantId)).toBe(true);
      const classifications = await tx<{ tenant_id: string }[]>`select tenant_id from catalog_classifications`;
      expect(classifications.every((row) => row.tenant_id === adminA.tenantId)).toBe(true);
    });

    await expect(sqlApp`delete from catalog_items`).rejects.toThrow();
    await expect(sqlApp`delete from catalog_units`).rejects.toThrow();
    await expect(sqlApp`delete from catalog_classifications`).rejects.toThrow();
  });

  it("alta de clasificación, selector de fabricación y rechazo sin clasificación", async () => {
    const pza = unitId(await listUnits(adminA), "PZA");
    const created = await classificationsPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/classifications`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({ code: "pt", name: "Producto terminado", manufacturable: true }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(created.status).toBe(200);
    const createdBody = (await created.json()) as ClassificationItem;
    expect(createdBody.code).toBe("PT");
    expect(createdBody.manufacturable).toBe(true);

    const capturaDenied = await classificationsPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/classifications`, {
        method: "POST",
        headers: authHeaders(captura),
        body: JSON.stringify({ code: "MP", name: "Materia prima", manufacturable: false }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(capturaDenied.status).toBe(403);

    const updated = await classificationPatch(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog/classifications/${createdBody.id}`, {
        method: "PATCH",
        headers: authHeaders(adminA),
        body: JSON.stringify({ name: "Terminado", manufacturable: false }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId, id: createdBody.id }) },
    );
    expect(updated.status).toBe(200);
    expect(((await updated.json()) as ClassificationItem).manufacturable).toBe(false);

    const missing = await catalogPost(
      new Request(`https://localhost/api/t/${adminA.tenantId}/catalog`, {
        method: "POST",
        headers: authHeaders(adminA),
        body: JSON.stringify({
          sku: "SIN-CLAS",
          name: "Sin clasificación",
          itemType: "producto",
          unitId: pza,
          lotTracked: false,
        }),
      }),
      { params: Promise.resolve({ tenantId: adminA.tenantId }) },
    );
    expect(missing.status).toBe(400);
  });
});
