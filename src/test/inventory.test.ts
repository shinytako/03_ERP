import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as branchPost } from "@/app/api/t/[tenantId]/branches/route";
import { POST as itemConfirmPost } from "@/app/api/t/[tenantId]/catalog/[id]/confirm/route";
import { POST as itemVoidPost } from "@/app/api/t/[tenantId]/catalog/[id]/void/route";
import { POST as catalogPost } from "@/app/api/t/[tenantId]/catalog/route";
import { GET as classificationsGet } from "@/app/api/t/[tenantId]/catalog/classifications/route";
import { GET as unitsGet } from "@/app/api/t/[tenantId]/catalog/units/route";
import { POST as seriesPost } from "@/app/api/t/[tenantId]/folio-series/route";
import { GET as kardexGet } from "@/app/api/t/[tenantId]/inventory/kardex/route";
import { POST as confirmPost } from "@/app/api/t/[tenantId]/inventory/movements/[id]/confirm/route";
import { POST as discardPost } from "@/app/api/t/[tenantId]/inventory/movements/[id]/discard/route";
import {
  GET as movementGet,
  PATCH as movementPatch,
} from "@/app/api/t/[tenantId]/inventory/movements/[id]/route";
import { POST as voidPost } from "@/app/api/t/[tenantId]/inventory/movements/[id]/void/route";
import {
  GET as movementsGet,
  POST as movementsPost,
} from "@/app/api/t/[tenantId]/inventory/movements/route";
import { GET as originFoliosGet } from "@/app/api/t/[tenantId]/inventory/origin-folios/route";
import { PATCH as reasonPatch } from "@/app/api/t/[tenantId]/inventory/reasons/[id]/route";
import {
  GET as reasonsGet,
  POST as reasonsPost,
} from "@/app/api/t/[tenantId]/inventory/reasons/route";
import {
  GET as warehouseGet,
  PATCH as warehousePatch,
} from "@/app/api/t/[tenantId]/inventory/warehouses/[id]/route";
import { PUT as warehouseUsersPut } from "@/app/api/t/[tenantId]/inventory/warehouses/[id]/users/route";
import {
  GET as warehousesGet,
  POST as warehousesPost,
} from "@/app/api/t/[tenantId]/inventory/warehouses/route";
import { PATCH as modulesPatch } from "@/app/api/t/[tenantId]/modules/route";
import { POST as partyConfirmPost } from "@/app/api/t/[tenantId]/parties/[id]/confirm/route";
import { POST as partiesPost } from "@/app/api/t/[tenantId]/parties/route";
import { POST as passwordPost } from "@/app/api/t/[tenantId]/password/change/route";
import { POST as userCreatePost } from "@/app/api/t/[tenantId]/users/route";
import { POST as loginPost } from "@/app/api/login/route";
import { POST as logoutPost } from "@/app/api/logout/route";
import { issueLoginCsrfToken } from "@/core/auth/csrf";
import { closeValkey } from "@/core/auth/valkey";
import { createTenantWithAdmin } from "@/core/bootstrap/create-tenant";
import { closeDb } from "@/core/db/client";
import { runInTenantTx } from "@/core/db/tx";
import { uuidv7 } from "@/core/ids";
import { BuiltModules } from "@/core/master/built-modules";
import { appSql, migratorSql, superSql } from "@/core/test/db";
import { testRfc } from "@/core/test/rfc";
import { InventoryService, type OriginRefType } from "@/modules/inventory/public";
import type { MovementRecord } from "@/modules/inventory/services/movements";

const origin = "https://localhost";
const PASSWORD = "nueva-clave-12";
const TABLES = [
  "warehouses",
  "user_warehouses",
  "movement_reasons",
  "inventory_lots",
  "inventory_movements",
  "inventory_movement_lines",
  "inventory_balances",
  "inventory_kardex",
];

type Session = {
  tenantId: string;
  userId: string;
  branchId: string;
  sessionId: string;
  csrfToken: string;
  rfc: string;
};

type Json = Record<string, unknown>;
type Reply<T> = { status: number; body: T; headers: Headers };
type SimpleRow = {
  warehouseId: string;
  productId: string;
  lotCode: string | null;
  quantity: string;
  unitCost: string;
  stockValue: string;
};
type DetailRow = SimpleRow & {
  folio: string;
  movementType: string;
  flow: string;
  balanceQuantity: string;
  lineAmount: string;
};
type LineBody = { productId: string; quantity: string; lotCode?: string; unitCost?: string };

type Handler = (
  request: Request,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  context: { params: Promise<any> },
) => Promise<Response>;

async function call<T = Json>(
  handler: Handler,
  session: Session,
  options: {
    method?: string;
    body?: unknown;
    id?: string;
    query?: string;
    branchId?: string | null;
    tenantId?: string;
  } = {},
): Promise<Reply<T>> {
  const tenantId = options.tenantId ?? session.tenantId;
  const headers = new Headers({
    "content-type": "application/json",
    origin,
    cookie: `__Host-erp_session=${session.sessionId}`,
    "x-csrf-token": session.csrfToken,
  });
  const branchId = options.branchId === undefined ? session.branchId : options.branchId;
  if (branchId) {
    headers.set("x-branch-id", branchId);
  }
  const response = await handler(
    new Request(`https://localhost/api/t/${tenantId}/prueba?${options.query ?? ""}`, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
    { params: Promise.resolve({ tenantId, id: options.id ?? "" }) },
  );
  return {
    status: response.status,
    body: (await response.json()) as T,
    headers: response.headers,
  };
}

async function login(input: {
  rfc: string;
  login: string;
  temporaryPassword: string;
  tenantId: string;
}): Promise<{ sessionId: string; csrfToken: string }> {
  const csrf = issueLoginCsrfToken();
  const response = await loginPost(
    new Request("https://localhost/api/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: `__Host-erp_login_csrf=${csrf}`,
        "x-real-ip": "10.10.10.80",
      },
      body: JSON.stringify({
        rfc: input.rfc,
        login: input.login,
        password: input.temporaryPassword,
        csrf,
      }),
    }),
  );
  expect(response.status).toBe(200);
  const { csrfToken } = (await response.json()) as { csrfToken: string };
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("__Host-erp_session="));
  const sessionId = cookie?.split(";")[0]?.split("=")[1] ?? "";
  const changed = await passwordPost(
    new Request(`https://localhost/api/t/${input.tenantId}/password/change`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        cookie: `__Host-erp_session=${sessionId}`,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({
        current: input.temporaryPassword,
        next: PASSWORD,
        confirm: PASSWORD,
      }),
    }),
    { params: Promise.resolve({ tenantId: input.tenantId }) },
  );
  expect(changed.status).toBe(200);
  return { sessionId, csrfToken: ((await changed.json()) as { csrfToken: string }).csrfToken };
}

async function createAdmin(prefix: string): Promise<Session> {
  const rfc = testRfc(prefix);
  const adminLogin = `admin${prefix.toLowerCase()}`;
  const created = await createTenantWithAdmin({
    rfc,
    legalName: `Empresa ${prefix}`,
    adminLogin,
    adminName: `Admin ${prefix}`,
  });
  const session = await login({
    rfc,
    login: adminLogin,
    temporaryPassword: created.temporaryPassword,
    tenantId: created.tenantId,
  });
  return {
    ...session,
    tenantId: created.tenantId,
    userId: created.adminUserId,
    branchId: created.branchId,
    rfc,
  };
}

async function setModule(session: Session, moduleKey: string, status: string): Promise<number> {
  return (await call(modulesPatch, session, { method: "PATCH", body: { moduleKey, status } })).status;
}

describe("almacén", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  // Solo observa pg_stat_activity: erp_migrator no ve las consultas de erp_app.
  const sqlSuper = superSql();
  let admin: Session;
  let adminB: Session;
  let captura: Session;
  let almacen: Session;
  let tecnico: Session;
  let lectura: Session;
  let main = "";
  let second = "";
  let unassigned = "";
  let serviceId = "";
  let skuCounter = 0;
  const reasons = new Map<string, string>();

  async function createUser(roleCode: string): Promise<Session> {
    const roles = await sqlMigrator<{ id: string }[]>`
      select id from roles where tenant_id = ${admin.tenantId}::uuid and code = ${roleCode}
    `;
    const userLogin = roleCode.replace("_", "");
    const created = await call<{ user: { id: string }; temporaryPassword: string }>(
      userCreatePost,
      admin,
      {
        body: {
          login: userLogin,
          displayName: `Cuenta ${roleCode}`,
          roleIds: [roles[0]?.id],
          branchIds: [admin.branchId],
        },
      },
    );
    expect(created.status).toBe(200);
    const session = await login({
      rfc: admin.rfc,
      login: userLogin,
      temporaryPassword: created.body.temporaryPassword,
      tenantId: admin.tenantId,
    });
    return { ...admin, ...session, userId: created.body.user.id };
  }

  async function createItem(itemType: "producto" | "servicio", lotTracked = false): Promise<string> {
    skuCounter += 1;
    const units = await call<{ items: Array<{ id: string; code: string }> }>(unitsGet, admin);
    const classifications = await call<{ items: Array<{ id: string; code: string }> }>(
      classificationsGet,
      admin,
    );
    const created = await call<{ id: string }>(catalogPost, admin, {
      body: {
        sku: `INV-${skuCounter}`,
        name: `Artículo ${skuCounter}`,
        itemType,
        unitId: units.body.items.find((unit) => unit.code === "PZA")?.id,
        lotTracked,
        classificationId: classifications.body.items.find((item) => item.code === "GEN")?.id,
      },
    });
    expect(created.status).toBe(200);
    const confirmed = await call(itemConfirmPost, admin, {
      id: created.body.id,
      body: { clientOperationId: uuidv7() },
    });
    expect(confirmed.status).toBe(200);
    return created.body.id;
  }

  async function createWarehouse(code: string, userIds: string[]): Promise<string> {
    const created = await call<{ id: string }>(warehousesPost, admin, {
      body: { code, name: `Almacén ${code}` },
    });
    expect(created.status).toBe(200);
    if (userIds.length > 0) {
      const assigned = await call(warehouseUsersPut, admin, {
        method: "PUT",
        id: created.body.id,
        body: { userIds },
      });
      expect(assigned.status).toBe(200);
    }
    return created.body.id;
  }

  function movementBody(type: string, lines: LineBody[], extra: Json = {}): Json {
    return {
      movementType: type,
      reasonId: reasons.get(type === "entrada" ? "0002" : "0003"),
      warehouseId: main,
      originType: "interno",
      lines,
      ...extra,
    };
  }

  function draft(type: string, lines: LineBody[], extra: Json = {}, session = almacen) {
    return call<MovementRecord>(movementsPost, session, { body: movementBody(type, lines, extra) });
  }

  function act(
    handler: Handler,
    id: string,
    body: Json = {},
    session = almacen,
    branchId?: string | null,
  ) {
    return call<MovementRecord & { error?: { code: string } }>(handler, session, {
      id,
      branchId,
      body: { clientOperationId: uuidv7(), ...body },
    });
  }

  /** Crea y confirma un movimiento; exige que la operación termine bien. */
  async function post(type: string, lines: LineBody[], extra: Json = {}): Promise<MovementRecord> {
    const created = await draft(type, lines, extra);
    expect(created.status).toBe(200);
    const confirmed = await act(confirmPost, created.body.id);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.status).toBe("confirmado");
    return confirmed.body;
  }

  async function stock(productId: string, warehouseId = main): Promise<SimpleRow[]> {
    const result = await call<{ items: SimpleRow[] }>(kardexGet, almacen, {
      query: `view=simple&warehouseId=${warehouseId}&productId=${productId}`,
    });
    expect(result.status).toBe(200);
    return result.body.items;
  }

  async function detail(productId: string, warehouseId = main): Promise<DetailRow[]> {
    const result = await call<{ items: DetailRow[] }>(kardexGet, almacen, {
      query: `view=detallada&warehouseId=${warehouseId}&productId=${productId}`,
    });
    expect(result.status).toBe(200);
    return result.body.items;
  }

  beforeAll(async () => {
    admin = await createAdmin("IVA");
    adminB = await createAdmin("IVB");
    for (const session of [admin, adminB]) {
      for (const moduleKey of ["partners", "catalog", "inventory"]) {
        expect(await setModule(session, moduleKey, "activo")).toBe(200);
      }
    }
    for (const [documentType, prefix] of [
      ["inventory_in", "EN"],
      ["inventory_out", "SA"],
      ["inventory_adjustment", "AJ"],
      ["inventory_reversal", "CM"],
    ]) {
      const series = await call(seriesPost, admin, {
        body: { branchId: admin.branchId, documentType, prefix, padLength: 6 },
      });
      expect(series.status).toBe(200);
    }
    captura = await createUser("captura");
    almacen = await createUser("almacen");
    tecnico = await createUser("tecnico_campo");
    lectura = await createUser("solo_lectura");
    const listed = await call<{ items: Array<{ id: string; code: string }> }>(reasonsGet, admin);
    for (const reason of listed.body.items) {
      reasons.set(reason.code, reason.id);
    }
    serviceId = await createItem("servicio");
  }, 60_000);

  afterAll(async () => {
    const development = await sqlMigrator<{ status: string }[]>`
      select status from tenants where rfc = 'AAA010101AAA'
    `;
    if (development[0]) {
      expect(development[0].status).toBe("activa");
    }
    await sqlApp.end({ timeout: 5 });
    await sqlMigrator.end({ timeout: 5 });
    await sqlSuper.end({ timeout: 5 });
    await closeDb();
    await closeValkey();
  });

  it("FORCE RLS en las ocho tablas y sin privilegios de borrado para erp_app", async () => {
    const rows = await sqlApp<
      { relname: string; forced: boolean; deletes: boolean; truncates: boolean; updates: boolean }[]
    >`
      select c.relname, c.relrowsecurity and c.relforcerowsecurity as forced,
             has_table_privilege(c.oid, 'DELETE') as deletes,
             has_table_privilege(c.oid, 'TRUNCATE') as truncates,
             has_table_privilege(c.oid, 'UPDATE') as updates
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname in ${sqlApp(TABLES)}
    `;
    expect(rows).toHaveLength(8);
    for (const row of rows) {
      expect(row.forced).toBe(true);
      expect(row.deletes).toBe(false);
      expect(row.truncates).toBe(false);
    }
    expect(rows.find((row) => row.relname === "inventory_kardex")?.updates).toBe(false);
    await expect(sqlApp`update inventory_kardex set folio = 'X'`).rejects.toThrow();
    await expect(sqlApp`delete from inventory_kardex`).rejects.toThrow();
    await expect(sqlApp`truncate inventory_kardex`).rejects.toThrow();
  });

  it("activar siembra 0001 a 0004 sin almacén; reactivar no duplica; los demás módulos siguen cerrados", async () => {
    const warehouses = await call<{ items: unknown[] }>(warehousesGet, admin);
    expect(warehouses.body.items).toHaveLength(0);
    expect(await setModule(admin, "inventory", "inactivo")).toBe(200);
    expect((await call(reasonsGet, admin)).status).toBe(403);
    expect(await setModule(admin, "inventory", "activo")).toBe(200);
    const listed = await call<{ items: Array<{ code: string; name: string; isSeed: boolean }> }>(
      reasonsGet,
      admin,
    );
    expect(listed.body.items.map((item) => [item.code, item.name, item.isSeed])).toEqual([
      ["0001", "Venta", true],
      ["0002", "Compra", true],
      ["0003", "Consumo", true],
      ["0004", "Corrección de inventario", true],
    ]);
    // Todos los módulos declarados están construidos: se simula que `manufacturing` no lo está.
    const isBuilt = BuiltModules.has.bind(BuiltModules);
    const spy = vi
      .spyOn(BuiltModules, "has")
      .mockImplementation((moduleKey) => moduleKey !== "manufacturing" && isBuilt(moduleKey));
    try {
      const rejected = await call<{ error: { message: string } }>(modulesPatch, admin, {
        method: "PATCH",
        body: { moduleKey: "manufacturing", status: "activo" },
      });
      expect(rejected.status).toBe(409);
      expect(rejected.body.error.message).toBe("Ese módulo todavía no está construido.");
      const rows = await sqlMigrator<{ status: string }[]>`
        select status from tenant_modules
        where tenant_id = ${admin.tenantId}::uuid and module_key = 'manufacturing'
      `;
      expect(rows[0]?.status).toBe("inactivo");
    } finally {
      spy.mockRestore();
    }
  });

  it("almacenes: alta, código único y fijo, asignación y consulta solo de lo asignado", async () => {
    const everyone = [admin, captura, almacen, tecnico, lectura].map((session) => session.userId);
    main = await createWarehouse(" cen ", everyone);
    second = await createWarehouse("NTE", [almacen.userId, admin.userId]);
    unassigned = await createWarehouse("SUR", []);
    const record = await call<{ code: string; status: string }>(warehouseGet, admin, { id: main });
    expect(record.body).toMatchObject({ code: "CEN", status: "activo" });

    expect((await call(warehousesPost, admin, { body: { code: "cen", name: "Otro" } })).status).toBe(409);
    expect((await call(warehousesPost, admin, { body: { code: " ", name: "Otro" } })).status).toBe(400);
    expect((await call(warehousesPost, admin, { body: { code: "X", name: " " } })).status).toBe(400);
    const patch = (body: Json, session = admin) =>
      call<{ name: string }>(warehousePatch, session, { method: "PATCH", id: main, body });
    expect((await patch({ code: "OTRO" })).status).toBe(409);
    expect((await patch({ name: "Central" })).body.name).toBe("Central");
    expect((await patch({ name: "No" }, almacen)).status).toBe(403);

    const adminList = await call<{ items: unknown[] }>(warehousesGet, admin);
    expect(adminList.body.items).toHaveLength(3);
    const capturaList = await call<{ items: Array<{ code: string }> }>(warehousesGet, captura);
    expect(capturaList.body.items.map((item) => item.code)).toEqual(["CEN"]);
    expect((await call(warehouseGet, captura, { id: second })).status).toBe(403);

    // Retirar y volver a asignar no borra la fila.
    const assign = (userIds: string[]) =>
      call(warehouseUsersPut, admin, { method: "PUT", id: second, body: { userIds } });
    expect((await assign([admin.userId])).status).toBe(200);
    expect((await call(warehouseGet, almacen, { id: second })).status).toBe(403);
    const revoked = await sqlMigrator<{ revoked: boolean }[]>`
      select revoked_at is not null as revoked from user_warehouses
      where warehouse_id = ${second}::uuid and user_id = ${almacen.userId}::uuid
    `;
    expect(revoked).toEqual([{ revoked: true }]);
    expect((await assign([admin.userId, almacen.userId])).status).toBe(200);
    expect((await call(warehouseGet, almacen, { id: second })).status).toBe(200);
    expect((await assign([adminB.userId])).status).toBe(404);
  });

  it("razones: siguiente código, semilla protegida y propia inactiva sin uso en borradores nuevos", async () => {
    const created = await call<{ id: string; code: string; isSeed: boolean }>(reasonsPost, admin, {
      body: { name: "Merma" },
    });
    expect(created.body).toMatchObject({ code: "0005", isSeed: false });
    const [sixth, seventh] = await Promise.all([
      call<{ code: string }>(reasonsPost, admin, { body: { name: "Donación" } }),
      call<{ code: string }>(reasonsPost, admin, { body: { name: "Muestra" } }),
    ]);
    expect([sixth.body.code, seventh.body.code].sort()).toEqual(["0006", "0007"]);

    const patch = (id: string, body: Json, session = admin) =>
      call(reasonPatch, session, { method: "PATCH", id, body });
    const seed = reasons.get("0001") ?? "";
    expect((await patch(seed, { status: "inactiva" })).status).toBe(409);
    expect((await patch(seed, { name: "Venta de mostrador" })).status).toBe(200);
    expect((await patch(seed, { name: "Venta" }, almacen)).status).toBe(403);
    expect((await patch(created.body.id, { status: "inactiva" })).status).toBe(200);

    const product = await createItem("producto");
    const line = { productId: product, quantity: "1", unitCost: "1" };
    expect((await draft("entrada", [line], { reasonId: created.body.id })).status).toBe(409);
  });

  it("borrador: Captura captura y las reglas de lote, costo, origen, fecha y artículo se aplican", async () => {
    const plain = await createItem("producto");
    const lot = await createItem("producto", true);
    const entry = { productId: plain, quantity: "1", unitCost: "2.50" };
    const status = async (type: string, lines: LineBody[], extra: Json = {}) =>
      (await draft(type, lines, extra, captura)).status;

    const saved = await draft("entrada", [entry], {}, captura);
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ status: "borrador", folio: null, confirmedAt: null });
    expect(await status("entrada", [{ ...entry, productId: lot, lotCode: " l-1 " }])).toBe(200);
    expect(await status("entrada", [{ ...entry, productId: lot }])).toBe(400);
    expect(await status("entrada", [{ ...entry, lotCode: "L-1" }])).toBe(400);
    expect(await status("entrada", [{ ...entry, productId: serviceId }])).toBe(409);
    expect(await status("entrada", [{ productId: plain, quantity: "1" }])).toBe(400);
    expect(await status("salida", [entry])).toBe(400);
    expect(await status("entrada", [{ ...entry, quantity: "0" }])).toBe(400);
    expect(await status("entrada", [{ ...entry, quantity: "-1" }])).toBe(400);
    expect(await status("entrada", [{ ...entry, unitCost: "1.1234567" }])).toBe(400);
    expect(await status("entrada", [])).toBe(400);
    expect(await status("ajuste", [entry])).toBe(400);
    expect(await status("contra-movimiento", [entry])).toBe(400);
    expect(await status("entrada", [entry], { confirmedAt: "2020-01-01" })).toBe(400);
    expect(await status("entrada", [entry], { originType: "repair" })).toBe(400);
    expect(await status("entrada", [entry], { originType: "repair", originFolio: "REP1" })).toBe(400);
    expect(await status("entrada", [entry], { originFolio: "REP-1" })).toBe(400);
    expect(await status("entrada", [entry], { partyId: uuidv7() })).toBe(404);
    expect((await call(movementsPost, captura, { branchId: null, body: movementBody("entrada", [entry]) })).status).toBe(400);

    const patched = await call<MovementRecord>(movementPatch, captura, {
      method: "PATCH",
      id: saved.body.id,
      body: movementBody("entrada", [
        { ...entry, quantity: "2" },
        { productId: lot, quantity: "3", unitCost: "1", lotCode: "l-9" },
      ]),
    });
    expect(patched.status).toBe(200);
    expect(patched.body.lines.map((line) => [line.quantity, line.lotCode])).toEqual([
      ["2", null],
      ["3", "L-9"],
    ]);

    expect((await act(confirmPost, saved.body.id, {}, captura)).status).toBe(403);
    expect((await act(discardPost, saved.body.id, {}, captura)).status).toBe(403);
    expect((await act(voidPost, saved.body.id, { reason: "No" }, captura)).status).toBe(403);
    expect((await act(voidPost, saved.body.id, { reason: "Borrador" })).status).toBe(409);
    expect((await act(confirmPost, saved.body.id)).status).toBe(200);
    // La partida retirada del borrador no movió existencia.
    expect((await stock(plain))[0]?.quantity).toBe("2");
  });

  it("tercero opcional: solo uno confirmado", async () => {
    const product = await createItem("producto");
    const party = await call<{ id: string }>(partiesPost, admin, {
      body: { displayName: "Proveedor Uno", personType: "moral", origin: "nacional", rfc: testRfc("PRV") },
    });
    expect(party.status).toBe(200);
    const lines = [{ productId: product, quantity: "1", unitCost: "1" }];
    expect((await draft("entrada", lines, { partyId: party.body.id })).status).toBe(404);
    const confirmed = await call(partyConfirmPost, admin, {
      id: party.body.id,
      body: { clientOperationId: uuidv7() },
    });
    expect(confirmed.status).toBe(200);
    const movement = await post("entrada", lines, { partyId: party.body.id });
    expect(movement.partyName).toBe("Proveedor Uno");
  });

  it("costo promedio, salida parcial, residual y salida mayor que la existencia", async () => {
    const product = await createItem("producto");
    const first = await post("entrada", [{ productId: product, quantity: "10", unitCost: "3.00" }]);
    expect(first.folio).toMatch(/^EN-[0-9]{6}$/);
    expect(Date.now() - new Date(first.confirmedAt ?? 0).getTime()).toBeLessThan(60_000);
    await post("entrada", [{ productId: product, quantity: "5", unitCost: "4.00" }]);
    expect((await stock(product))[0]).toMatchObject({
      quantity: "15",
      unitCost: "3.333333",
      stockValue: "50.000000",
    });

    const partial = await post("salida", [{ productId: product, quantity: "4" }]);
    expect(partial.lines[0]).toMatchObject({ unitCost: "3.333333", lineAmount: "13.333332" });
    expect((await stock(product))[0]).toMatchObject({ quantity: "11", stockValue: "36.666668" });

    const tooMuch = await draft("salida", [{ productId: product, quantity: "11.000001" }]);
    expect((await act(confirmPost, tooMuch.body.id)).status).toBe(409);
    expect((await stock(product))[0]?.quantity).toBe("11");

    const last = await post("salida", [{ productId: product, quantity: "11" }]);
    expect(last.lines[0]?.lineAmount).toBe("36.666668");
    const empty = (await stock(product))[0];
    expect(Number(empty?.quantity)).toBe(0);
    expect(Number(empty?.stockValue)).toBe(0);

    const rows = await detail(product);
    expect(rows.map((row) => [row.flow, row.quantity, row.balanceQuantity])).toEqual([
      ["entrada", "10", "10"],
      ["entrada", "5", "15"],
      ["salida", "4", "11"],
      ["salida", "11", "0"],
    ]);
    expect(rows[0]).toMatchObject({ folio: first.folio, unitCost: "3.00", lineAmount: "30.000000" });

    const costAudit = await sqlMigrator<{ total: number }[]>`
      select count(*)::int as total from audit_logs
      where action = 'inventory_balance.cost_changed' and entity_id = ${first.id}::uuid
    `;
    expect(costAudit[0]?.total).toBe(1);
  });

  it("lote: nace en la entrada, el promedio es por lote y los demás movimientos exigen que exista", async () => {
    const product = await createItem("producto", true);
    await post("entrada", [
      { productId: product, quantity: "2", unitCost: "10", lotCode: "a1" },
      { productId: product, quantity: "4", unitCost: "20", lotCode: "B1" },
    ]);
    const rows = await stock(product);
    expect(rows.map((row) => [row.lotCode, row.quantity, row.unitCost]).sort()).toEqual([
      ["A1", "2", "10.000000"],
      ["B1", "4", "20.000000"],
    ]);
    const fails = async (type: string, line: LineBody, extra: Json = {}) => {
      const created = await draft(type, [line], extra);
      expect(created.status).toBe(200);
      return (await act(confirmPost, created.body.id)).status;
    };
    const missing = { productId: product, quantity: "1", lotCode: "ZZ" };
    expect(await fails("salida", missing)).toBe(409);
    expect(await fails("ajuste", missing, { adjustmentDirection: "disminucion" })).toBe(409);
    expect(
      await fails("ajuste", { ...missing, unitCost: "5" }, { adjustmentDirection: "aumento" }),
    ).toBe(409);
    // El mismo código en otro almacén es otro lote.
    expect(await fails("salida", { ...missing, lotCode: "A1" }, { warehouseId: second })).toBe(409);
  });

  it("ajuste: aumento con costo recalcula el promedio y disminución sale a promedio", async () => {
    const product = await createItem("producto");
    await post("entrada", [{ productId: product, quantity: "1", unitCost: "10" }]);
    const up = { adjustmentDirection: "aumento" };
    const down = { adjustmentDirection: "disminucion" };
    expect((await draft("ajuste", [{ productId: product, quantity: "1" }], up)).status).toBe(400);
    const increase = await post("ajuste", [{ productId: product, quantity: "1", unitCost: "20" }], up);
    expect(increase.folio).toMatch(/^AJ-/);
    expect((await stock(product))[0]?.unitCost).toBe("15.000000");
    const decrease = await post("ajuste", [{ productId: product, quantity: "1" }], down);
    expect(decrease.lines[0]?.lineAmount).toBe("15.000000");
  });

  it("origen externo normalizado, consulta pública y traslado como salida y entrada", async () => {
    const product = await createItem("producto");
    await post("entrada", [{ productId: product, quantity: "5", unitCost: "2" }]);
    const line = { productId: product, quantity: "1" };
    const folio = `os-${Date.now()}`;
    const outbound = await post("salida", [line], {
      originType: "field_service",
      originFolio: ` ${folio} `,
    });
    expect(outbound.originFolio).toBe(folio.toUpperCase());
    expect((await act(voidPost, outbound.id, { reason: "Orden cancelada" })).status).toBe(200);

    const consult = (originType: string, originFolio: string, session = tecnico) =>
      runInTenantTx(
        {
          requestId: uuidv7(),
          userId: session.userId,
          tenantId: session.tenantId,
          permission: "core.session.use",
        },
        "core.session.use",
        (tx, context) =>
          InventoryService.listMovementsByOrigin(tx, context, {
            originType: originType as OriginRefType,
            originFolio,
          }),
      );
    const found = await consult("field_service", folio);
    expect(found.map((item) => [item.movementType, item.status])).toEqual([
      ["salida", "anulado"],
      ["contra-movimiento", "confirmado"],
    ]);
    expect(found[0]?.lines).toEqual([
      { productId: product, lotCode: null, quantity: "1", unitCost: "2.000000", lineAmount: "2.000000" },
    ]);
    expect(await consult("repair", folio)).toEqual([]);
    expect(await consult("field_service", folio, adminB)).toEqual([]);
    await expect(consult("field_service", "sin folio")).rejects.toMatchObject({ status: 400 });
    await expect(consult("interno", folio)).rejects.toMatchObject({ status: 400 });

    await post("salida", [{ productId: product, quantity: "2" }]);
    await post("entrada", [{ productId: product, quantity: "2", unitCost: "2" }], {
      warehouseId: second,
    });
    expect((await stock(product))[0]?.quantity).toBe("3");
    expect((await stock(product, second))[0]?.quantity).toBe("2");
  });

  it("descartar no emite folio, no se reabre y deja bitácora", async () => {
    const product = await createItem("producto");
    const lines = [{ productId: product, quantity: "1", unitCost: "1" }];
    const created = await draft("entrada", lines);
    const discarded = await act(discardPost, created.body.id);
    expect(discarded.body).toMatchObject({ status: "descartado", folio: null });
    expect((await act(confirmPost, created.body.id)).status).toBe(409);
    const reopened = await call(movementPatch, almacen, {
      method: "PATCH",
      id: created.body.id,
      body: movementBody("entrada", lines),
    });
    expect(reopened.status).toBe(409);
    const confirmed = await post("entrada", lines);
    expect((await act(discardPost, confirmed.id)).status).toBe(409);
    const audit = await sqlMigrator<{ action: string }[]>`
      select action from audit_logs where entity_id = ${created.body.id}::uuid order by created_at
    `;
    expect(audit.map((row) => row.action)).toEqual([
      "inventory_movement.created",
      "inventory_movement.discarded",
    ]);
  });

  it("anular: contra-movimiento con folio propio, motivo en bitácora y valor revertido", async () => {
    const product = await createItem("producto");
    await post("entrada", [{ productId: product, quantity: "2", unitCost: "10" }]);
    const entry = await post("entrada", [{ productId: product, quantity: "2", unitCost: "20" }]);
    expect((await act(voidPost, entry.id, { reason: "  " })).status).toBe(400);
    const voided = await act(voidPost, entry.id, { reason: "Factura equivocada" });
    expect(voided.status).toBe(200);
    expect(voided.body.status).toBe("anulado");
    expect(voided.body.reversalFolio).toMatch(/^CM-[0-9]{6}$/);
    expect((await stock(product))[0]).toMatchObject({
      quantity: "2",
      unitCost: "10.000000",
      stockValue: "20.000000",
    });
    const reversalId = voided.body.reversalId ?? "";
    const reversal = await call<MovementRecord>(movementGet, almacen, { id: reversalId });
    expect(reversal.body).toMatchObject({
      movementType: "contra-movimiento",
      status: "confirmado",
      reversedMovementId: entry.id,
      reversedFolio: entry.folio,
    });
    expect((await act(voidPost, reversalId, { reason: "No" })).status).toBe(409);
    expect((await act(voidPost, entry.id, { reason: "Otra vez" })).status).toBe(409);
    const audit = await sqlMigrator<{ reason: string }[]>`
      select reason from audit_logs
      where entity_id = ${entry.id}::uuid and action = 'inventory_movement.voided'
    `;
    expect(audit).toEqual([{ reason: "Factura equivocada" }]);
    expect((await detail(product)).at(-1)).toMatchObject({
      movementType: "contra-movimiento",
      flow: "salida",
      balanceQuantity: "2",
    });
  });

  it("anular una entrada sin lote se rechaza con salida posterior vigente y procede si esa salida se anuló", async () => {
    const product = await createItem("producto");
    const entry = await post("entrada", [{ productId: product, quantity: "10", unitCost: "5" }]);
    const outbound = await post("salida", [{ productId: product, quantity: "1" }]);
    expect((await act(voidPost, entry.id, { reason: "Error" })).status).toBe(409);
    // Una entrada posterior a la salida sí está disponible.
    const later = await post("entrada", [{ productId: product, quantity: "3", unitCost: "8" }]);
    expect((await act(voidPost, later.id, { reason: "Error" })).status).toBe(200);
    expect((await act(voidPost, outbound.id, { reason: "Error" })).status).toBe(200);
    expect((await stock(product))[0]).toMatchObject({ quantity: "10", stockValue: "50.000000" });
    expect((await act(voidPost, entry.id, { reason: "Error" })).status).toBe(200);
    const row = (await stock(product))[0];
    expect([Number(row?.quantity), Number(row?.stockValue)]).toEqual([0, 0]);
  });

  it("anular una entrada con lote se rechaza si el lote ya fue consumido", async () => {
    const product = await createItem("producto", true);
    const entry = await post("entrada", [
      { productId: product, quantity: "3", unitCost: "5", lotCode: "C1" },
    ]);
    const other = await post("entrada", [
      { productId: product, quantity: "3", unitCost: "5", lotCode: "C2" },
    ]);
    await post("salida", [{ productId: product, quantity: "1", lotCode: "C1" }]);
    expect((await act(voidPost, entry.id, { reason: "Error" })).status).toBe(409);
    expect((await act(voidPost, other.id, { reason: "Error" })).status).toBe(200);
  });

  it("almacén: con existencia no se inactiva; inactivo no recibe movimientos y conserva el kardex", async () => {
    const extra = await createWarehouse("TMP", [almacen.userId]);
    const product = await createItem("producto");
    const setStatus = (status: string) =>
      call(warehousePatch, admin, { method: "PATCH", id: extra, body: { status } });
    const lines = [{ productId: product, quantity: "1", unitCost: "1" }];
    await post("entrada", lines, { warehouseId: extra });
    const pending = await draft("entrada", lines, { warehouseId: extra });
    expect((await setStatus("inactivo")).status).toBe(409);
    await post("salida", [{ productId: product, quantity: "1" }], { warehouseId: extra });
    expect((await setStatus("inactivo")).status).toBe(200);
    expect((await draft("entrada", lines, { warehouseId: extra })).status).toBe(409);
    expect((await act(confirmPost, pending.body.id)).status).toBe(409);
    expect(await detail(product, extra)).toHaveLength(2);
    expect((await setStatus("activo")).status).toBe(200);
    expect((await act(confirmPost, pending.body.id)).status).toBe(200);
  });

  it("kardex: exige vista, filtra por lote y fechas, y pagina", async () => {
    const product = await createItem("producto", true);
    await post("entrada", [
      { productId: product, quantity: "1", unitCost: "1", lotCode: "K1" },
      { productId: product, quantity: "2", unitCost: "1", lotCode: "K2" },
    ]);
    const read = (query: string) =>
      call<{ items: DetailRow[]; next_cursor: string | null }>(kardexGet, almacen, { query });
    expect((await read("")).status).toBe(400);
    expect((await read("view=otra")).status).toBe(400);
    expect((await read("view=detallada&from=2026-02-31")).status).toBe(400);
    for (const view of ["simple", "detallada"]) {
      const base = `view=${view}&productId=${product}`;
      expect((await read(`${base}&lotCode=k2`)).body.items.map((row) => row.quantity)).toEqual(["2"]);
      const firstPage = await read(`${base}&limit=1`);
      const nextPage = await read(`${base}&limit=1&cursor=${firstPage.body.next_cursor}`);
      expect(nextPage.body.next_cursor).toBeNull();
      expect(
        [...firstPage.body.items, ...nextPage.body.items].map((row) => row.lotCode).sort(),
      ).toEqual(["K1", "K2"]);
    }
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
    const dated = `view=detallada&productId=${product}`;
    expect((await read(`${dated}&from=${today}&to=${today}`)).body.items).toHaveLength(2);
    expect((await read(`${dated}&to=2020-01-01`)).body.items).toHaveLength(0);
  });

  it("folios de origen: el selector pide un módulo activo y el permiso de borrador", async () => {
    expect((await call(originFoliosGet, almacen, { query: "originType=interno" })).status).toBe(400);
    expect((await call(originFoliosGet, almacen, { query: "originType=repair" })).status).toBe(403);
    expect((await call(originFoliosGet, captura, { query: "originType=field_service" })).status).toBe(403);
    for (const session of [tecnico, lectura]) {
      expect((await call(originFoliosGet, session, { query: "originType=repair" })).status).toBe(403);
    }
  });

  it("aislamiento: permiso, empresa, pestaña ajena, sucursal y almacén no asignados", async () => {
    const product = await createItem("producto");
    const lines = [{ productId: product, quantity: "1", unitCost: "1" }];
    const movement = await post("entrada", lines);

    expect((await call(kardexGet, tecnico, { query: "view=simple" })).status).toBe(200);
    expect((await call(kardexGet, captura, { query: "view=simple" })).status).toBe(403);
    for (const session of [tecnico, lectura]) {
      expect((await draft("entrada", lines, {}, session)).status).toBe(403);
      expect((await act(confirmPost, movement.id, {}, session)).status).toBe(403);
      expect((await act(voidPost, movement.id, { reason: "No" }, session)).status).toBe(403);
      expect((await act(discardPost, movement.id, {}, session)).status).toBe(403);
    }
    expect((await call(warehousesPost, almacen, { body: { code: "X", name: "X" } })).status).toBe(403);

    // Almacén no asignado, incluida Administración.
    for (const session of [admin, almacen]) {
      expect((await draft("entrada", lines, { warehouseId: unassigned }, session)).status).toBe(403);
      const query = `view=simple&warehouseId=${unassigned}`;
      expect((await call(kardexGet, session, { query })).status).toBe(403);
    }
    const inSecond = await post("entrada", lines, { warehouseId: second });
    expect((await call(movementGet, lectura, { id: inSecond.id })).status).toBe(403);
    const listed = await call<{ items: MovementRecord[] }>(movementsGet, lectura, { query: "limit=100" });
    expect(listed.body.items.every((item) => item.warehouseId === main)).toBe(true);

    // Sucursal: falta, no asignada y distinta de la del movimiento.
    const branch = await call<{ id: string }>(branchPost, admin, {
      body: { code: "NORTE", name: "Norte" },
    });
    expect(branch.status).toBe(200);
    const pending = await draft("entrada", lines);
    expect((await act(confirmPost, pending.body.id, {}, almacen, null)).status).toBe(400);
    expect((await act(confirmPost, pending.body.id, {}, almacen, branch.body.id)).status).toBe(403);
    await sqlMigrator`
      insert into user_branches (tenant_id, user_id, branch_id, created_by, created_at)
      values (${admin.tenantId}::uuid, ${almacen.userId}::uuid, ${branch.body.id}::uuid, ${admin.userId}::uuid, now())
    `;
    // Sin serie activa en esa sucursal no hay confirmación ni movimiento de existencia.
    expect((await act(confirmPost, pending.body.id, {}, almacen, branch.body.id)).status).toBe(409);
    expect((await stock(product))[0]?.quantity).toBe("1");
    expect(
      (await act(voidPost, movement.id, { reason: "No" }, almacen, branch.body.id)).status,
    ).toBe(409);

    // Otra empresa y pestaña ajena.
    expect((await call(movementGet, adminB, { id: movement.id })).status).toBe(404);
    expect((await call(warehouseGet, adminB, { id: main })).status).toBe(404);
    expect((await act(voidPost, movement.id, { reason: "No" }, adminB)).status).toBe(404);
    expect((await draft("entrada", lines, {}, adminB)).status).toBe(403);
    expect((await call(movementsGet, admin, { tenantId: adminB.tenantId })).status).toBe(403);

    await sqlApp.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${adminB.userId}, true)`;
      await tx`select set_config('app.tenant_id', ${adminB.tenantId}, true)`;
      for (const table of TABLES) {
        const rows = await tx<{ tenant_id: string }[]>`select tenant_id from ${tx(table)}`;
        expect(rows.every((row) => row.tenant_id === adminB.tenantId)).toBe(true);
      }
    });
  });

  it("la base impide reescribir un movimiento cerrado y sus partidas", async () => {
    const product = await createItem("producto");
    const movement = await post("entrada", [{ productId: product, quantity: "1", unitCost: "1" }]);
    const attempt = (run: (tx: Parameters<Parameters<typeof sqlApp.begin>[1]>[0]) => Promise<unknown>) =>
      sqlApp.begin(async (tx) => {
        await tx`select set_config('app.user_id', ${admin.userId}, true)`;
        await tx`select set_config('app.tenant_id', ${admin.tenantId}, true)`;
        await run(tx);
      });
    const id = movement.id;
    await expect(
      attempt((tx) => tx`update inventory_movements set folio = 'X-1' where id = ${id}::uuid`),
    ).rejects.toThrow(/invalid movement transition/);
    await expect(
      attempt((tx) => tx`update inventory_movements set status = 'anulado' where id = ${id}::uuid`),
    ).rejects.toThrow(/void requires a reason/);
    await expect(
      attempt((tx) => tx`update inventory_movement_lines set quantity = 9 where movement_id = ${id}::uuid`),
    ).rejects.toThrow(/movement lines locked/);
    await expect(
      attempt((tx) => tx`update warehouses set code = 'ZZZ' where id = ${main}::uuid`),
    ).rejects.toThrow(/warehouse identity locked/);
  });

  it("idempotencia: confirmar, anular y descartar no repiten efecto ni folio", async () => {
    const product = await createItem("producto");
    const lines = [{ productId: product, quantity: "1", unitCost: "1" }];
    const created = await draft("entrada", lines);
    const clientOperationId = uuidv7();
    const first = await act(confirmPost, created.body.id, { clientOperationId });
    const retry = await act(confirmPost, created.body.id, { clientOperationId });
    expect([first.status, retry.status]).toEqual([200, 200]);
    expect(retry.body.folio).toBe(first.body.folio);
    expect((await stock(product))[0]?.quantity).toBe("1");

    const other = await draft("entrada", lines);
    const different = await act(confirmPost, other.body.id, { clientOperationId });
    expect(different.status).toBe(409);
    expect(different.body.error?.code).toBe("idempotency_conflict");
    const foreign = await act(confirmPost, created.body.id, { clientOperationId }, admin);
    expect(foreign.status).toBe(409);
    expect(foreign.body.error?.code).toBe("idempotency_conflict");
    expect(foreign.body.folio).toBeUndefined();

    const voidKey = { clientOperationId: uuidv7(), reason: "Repetido" };
    const voided = await act(voidPost, created.body.id, voidKey);
    const voidRetry = await act(voidPost, created.body.id, voidKey);
    expect(voidRetry.body.reversalFolio).toBe(voided.body.reversalFolio);
    expect(await detail(product)).toHaveLength(2);

    const discardKey = { clientOperationId: uuidv7() };
    expect((await act(discardPost, other.body.id, discardKey)).status).toBe(200);
    expect((await act(discardPost, other.body.id, discardKey)).status).toBe(200);
  });

  it("en curso responde 409 con Retry-After, y la serie se bloquea después de la existencia", async () => {
    const product = await createItem("producto");
    const lines = [{ productId: product, quantity: "1", unitCost: "1" }];
    await post("entrada", lines);
    const created = await draft("entrada", lines);
    const clientOperationId = uuidv7();
    let running: ReturnType<typeof act> | undefined;
    await sqlMigrator.begin(async (tx) => {
      await tx`select 1 from inventory_balances where product_id = ${product}::uuid for update`;
      running = act(confirmPost, created.body.id, { clientOperationId });
      await vi.waitFor(
        async () => {
          const waiting = await sqlSuper<{ total: number }[]>`
            select count(*)::int as total from pg_stat_activity
            where wait_event_type = 'Lock' and query like '%from inventory_balances%'
          `;
          expect(waiting[0]?.total).toBeGreaterThan(0);
        },
        { timeout: 10_000, interval: 50 },
      );
      const again = await act(confirmPost, created.body.id, { clientOperationId });
      expect(again.status).toBe(409);
      expect(again.body.error?.code).toBe("idempotency_in_progress");
      expect(again.headers.get("Retry-After")).toBe("1");
      // La confirmación espera la existencia y todavía no toma la serie.
      const series = await tx`
        select id from folio_series
        where tenant_id = ${admin.tenantId}::uuid and document_type = 'inventory_in'
        for update nowait
      `;
      expect(series).toHaveLength(1);
    });
    expect((await running)?.status).toBe(200);
  });

  it("confirmaciones simultáneas: folios distintos y nunca existencia negativa", async () => {
    const product = await createItem("producto");
    const another = await createItem("producto");
    const entry = (productId: string) => ({ productId, quantity: "5", unitCost: "1" });
    // Partidas en orden inverso: el orden fijo de bloqueo evita el abrazo mortal.
    const drafts = await Promise.all([
      draft("entrada", [entry(product), entry(another)]),
      draft("entrada", [entry(another), entry(product)]),
      draft("entrada", [entry(product)]),
    ]);
    const entries = await Promise.all(drafts.map((item) => act(confirmPost, item.body.id)));
    expect(entries.map((item) => item.status)).toEqual([200, 200, 200]);
    expect(new Set(entries.map((item) => item.body.folio)).size).toBe(3);
    expect((await stock(product))[0]).toMatchObject({ quantity: "15", stockValue: "15.000000" });

    const exits = await Promise.all(
      ["10", "10"].map((quantity) => draft("salida", [{ productId: product, quantity }])),
    );
    const results = await Promise.all(exits.map((item) => act(confirmPost, item.body.id)));
    expect(results.map((item) => item.status).sort()).toEqual([200, 409]);
    expect((await stock(product))[0]?.quantity).toBe("5");

    const folios = await sqlMigrator<{ total: number; distintos: number }[]>`
      select count(*)::int as total, count(distinct folio)::int as distintos
      from inventory_movements where tenant_id = ${admin.tenantId}::uuid and folio is not null
    `;
    expect(folios[0]?.distintos).toBe(folios[0]?.total);
  });

  it("Catálogo rechaza anular con existencia y no consulta Almacén si está inactivo", async () => {
    const product = await createItem("producto");
    const outOfStock = await createItem("producto");
    const other = await createItem("producto");
    await post("entrada", [{ productId: product, quantity: "1", unitCost: "1" }]);
    await post("entrada", [{ productId: outOfStock, quantity: "1", unitCost: "1" }]);
    const exit = await post("salida", [{ productId: outOfStock, quantity: "1" }]);
    const voidItem = (id: string) =>
      call(itemVoidPost, admin, { id, body: { clientOperationId: uuidv7(), reason: "Prueba" } });
    const spy = vi.spyOn(InventoryService, "productHasOnHand");
    try {
      expect((await voidItem(product)).status).toBe(409);
      expect(spy).toHaveBeenCalledTimes(1);
      const status = await sqlMigrator<{ status: string }[]>`
        select status from catalog_items where id = ${product}::uuid
      `;
      expect(status[0]?.status).toBe("confirmado");
      expect((await voidItem(outOfStock)).status).toBe(200);
      // Con el artículo anulado, revertir su salida regresaría existencia.
      expect((await act(voidPost, exit.id, { reason: "No" })).status).toBe(404);

      spy.mockClear();
      expect(await setModule(admin, "inventory", "inactivo")).toBe(200);
      expect((await voidItem(other)).status).toBe(200);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      expect(await setModule(admin, "inventory", "activo")).toBe(200);
    }
    const onHand = (id: string) =>
      runInTenantTx(
        {
          requestId: uuidv7(),
          userId: captura.userId,
          tenantId: captura.tenantId,
          permission: "core.session.use",
        },
        "core.session.use",
        (tx, context) => InventoryService.productHasOnHand(tx, context, id),
      );
    expect(await onHand(product)).toBe(true);
    expect(await onHand(outOfStock)).toBe(false);
    expect(await onHand(uuidv7())).toBe(false);
  });

  it("logout invalida la sesión en el servidor", async () => {
    expect((await call(warehousesGet, lectura)).status).toBe(200);
    expect((await call(logoutPost as Handler, lectura, { body: {} })).status).toBe(200);
    expect((await call(warehousesGet, lectura)).status).toBe(401);
  });
});
