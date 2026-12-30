import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as branchPost } from "@/app/api/t/[tenantId]/branches/route";
import { POST as itemConfirmPost } from "@/app/api/t/[tenantId]/catalog/[id]/confirm/route";
import { POST as itemVoidPost } from "@/app/api/t/[tenantId]/catalog/[id]/void/route";
import { POST as catalogPost } from "@/app/api/t/[tenantId]/catalog/route";
import { GET as classificationsGet } from "@/app/api/t/[tenantId]/catalog/classifications/route";
import { GET as unitsGet } from "@/app/api/t/[tenantId]/catalog/units/route";
import { PATCH as seriesPatch } from "@/app/api/t/[tenantId]/folio-series/[id]/route";
import { POST as seriesPost } from "@/app/api/t/[tenantId]/folio-series/route";
import { POST as movementConfirmPost } from "@/app/api/t/[tenantId]/inventory/movements/[id]/confirm/route";
import { POST as movementVoidPost } from "@/app/api/t/[tenantId]/inventory/movements/[id]/void/route";
import { POST as movementsPost } from "@/app/api/t/[tenantId]/inventory/movements/route";
import { GET as originFoliosGet } from "@/app/api/t/[tenantId]/inventory/origin-folios/route";
import { GET as reasonsGet } from "@/app/api/t/[tenantId]/inventory/reasons/route";
import { PUT as warehouseUsersPut } from "@/app/api/t/[tenantId]/inventory/warehouses/[id]/users/route";
import { POST as warehousesPost } from "@/app/api/t/[tenantId]/inventory/warehouses/route";
import { PATCH as modulesPatch } from "@/app/api/t/[tenantId]/modules/route";
import { POST as partyConfirmPost } from "@/app/api/t/[tenantId]/parties/[id]/confirm/route";
import { POST as partyVoidPost } from "@/app/api/t/[tenantId]/parties/[id]/void/route";
import { POST as partiesPost } from "@/app/api/t/[tenantId]/parties/route";
import { POST as passwordPost } from "@/app/api/t/[tenantId]/password/change/route";
import { POST as orderConfirmPost } from "@/app/api/t/[tenantId]/repairs/orders/[id]/confirm/route";
import { POST as deliveryPost } from "@/app/api/t/[tenantId]/repairs/orders/[id]/delivery/route";
import { POST as deliveryVoidPost } from "@/app/api/t/[tenantId]/repairs/orders/[id]/delivery/void/route";
import { POST as orderDiscardPost } from "@/app/api/t/[tenantId]/repairs/orders/[id]/discard/route";
import {
  GET as orderReportsGet,
  POST as reportsPost,
} from "@/app/api/t/[tenantId]/repairs/orders/[id]/reports/route";
import {
  GET as orderGet,
  PATCH as orderPatch,
} from "@/app/api/t/[tenantId]/repairs/orders/[id]/route";
import { POST as orderVoidPost } from "@/app/api/t/[tenantId]/repairs/orders/[id]/void/route";
import {
  GET as ordersGet,
  POST as ordersPost,
} from "@/app/api/t/[tenantId]/repairs/orders/route";
import { GET as reconciliationGet } from "@/app/api/t/[tenantId]/repairs/reconciliation/route";
import { POST as reportConfirmPost } from "@/app/api/t/[tenantId]/repairs/reports/[id]/confirm/route";
import { POST as reportDiscardPost } from "@/app/api/t/[tenantId]/repairs/reports/[id]/discard/route";
import {
  GET as reportGet,
  PATCH as reportPatch,
} from "@/app/api/t/[tenantId]/repairs/reports/[id]/route";
import { POST as reportVoidPost } from "@/app/api/t/[tenantId]/repairs/reports/[id]/void/route";
import { POST as userCreatePost } from "@/app/api/t/[tenantId]/users/route";
import { POST as loginPost } from "@/app/api/login/route";
import { issueLoginCsrfToken } from "@/core/auth/csrf";
import { closeValkey } from "@/core/auth/valkey";
import { createTenantWithAdmin } from "@/core/bootstrap/create-tenant";
import { closeDb } from "@/core/db/client";
import { runInTenantTx } from "@/core/db/tx";
import { uuidv7 } from "@/core/ids";
import { visibleNav } from "@/core/shell/nav";
import { appSql, migratorSql, superSql } from "@/core/test/db";
import { testRfc } from "@/core/test/rfc";
import { InventoryService } from "@/modules/inventory/public";
import type { MovementRecord } from "@/modules/inventory/services/movements";
import { REPAIRS_PERMISSIONS } from "@/modules/repairs/permissions";
import { RepairsService } from "@/modules/repairs/public";
import type { OrderItem, OrderRecord } from "@/modules/repairs/services/orders";
import type { ReconciliationItem } from "@/modules/repairs/services/reconciliation";
import type { ReportRecord } from "@/modules/repairs/services/reports";

const origin = "https://localhost";
const PASSWORD = "nueva-clave-12";
const DAY_MS = 24 * 60 * 60 * 1000;
const TABLES = ["repair_orders", "repair_reports", "repair_report_lines", "repair_deliveries"];

type Session = {
  tenantId: string;
  userId: string;
  branchId: string;
  sessionId: string;
  csrfToken: string;
  rfc: string;
};
type Json = Record<string, unknown>;
type ErrorBody = { error?: { code: string; message: string } };
type Reply<T> = { status: number; body: T & ErrorBody; headers: Headers };
type Page<T> = { items: T[]; next_cursor: string | null };

type Handler = (
  request: Request,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  context: { params: Promise<any> },
) => Promise<Response>;

type CallOptions = {
  method?: string;
  body?: unknown;
  id?: string;
  query?: string;
  branchId?: string | null;
  tenantId?: string;
};

async function call<T = Json>(
  handler: Handler,
  session: Session,
  options: CallOptions = {},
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
    body: (await response.json()) as T & ErrorBody,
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
        "x-real-ip": "10.10.10.91",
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

/** Fecha de México con un desfase en días. */
function dateOf(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * DAY_MS).toLocaleDateString("en-CA", {
    timeZone: "America/Mexico_City",
  });
}

describe("reparaciones", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  // Observa pg_stat_activity.
  const sqlSuper = superSql();
  let admin: Session;
  let adminB: Session;
  let captura: Session;
  let almacen: Session;
  let tecnico: Session;
  let lectura: Session;
  let north = "";
  let warehouse = "";
  let product = "";
  let product2 = "";
  let party = "";
  let counter = 0;
  const reasons = new Map<string, string>();

  /** Operación idempotente: confirmar, descartar, anular o entregar. */
  function act<T = OrderRecord & ReportRecord>(
    handler: Handler,
    id: string,
    body: Json = {},
    session = admin,
    branchId?: string | null,
  ) {
    return call<T>(handler, session, {
      id,
      branchId,
      body: { clientOperationId: uuidv7(), ...body },
    });
  }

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
          displayName: `Cuenta ${userLogin}`,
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

  async function createItem(itemType: "producto" | "servicio", confirm = true): Promise<string> {
    counter += 1;
    const units = await call<{ items: Array<{ id: string; code: string }> }>(unitsGet, admin);
    const classifications = await call<{ items: Array<{ id: string; code: string }> }>(
      classificationsGet,
      admin,
    );
    const created = await call<{ id: string }>(catalogPost, admin, {
      body: {
        sku: `RP-${counter}`,
        name: `Artículo ${counter}`,
        itemType,
        unitId: units.body.items.find((unit) => unit.code === "PZA")?.id,
        lotTracked: false,
        classificationId: classifications.body.items.find((item) => item.code === "GEN")?.id,
      },
    });
    expect(created.status).toBe(200);
    if (confirm) {
      expect((await act(itemConfirmPost, created.body.id)).status).toBe(200);
    }
    return created.body.id;
  }

  async function createParty(session = admin, confirm = true): Promise<string> {
    counter += 1;
    const created = await call<{ id: string }>(partiesPost, session, {
      body: { displayName: `Cliente ${counter}`, personType: "moral", origin: "nacional", rfc: testRfc("CLR") },
    });
    expect(created.status).toBe(200);
    if (confirm) {
      expect((await act(partyConfirmPost, created.body.id, {}, session)).status).toBe(200);
    }
    return created.body.id;
  }

  function orderBody(extra: Json = {}): Json {
    return {
      partyId: party,
      equipmentDescription: "Bomba de agua",
      reportedIssue: "No enciende",
      ...extra,
    };
  }

  async function draftOrder(extra: Json = {}, branchId?: string): Promise<OrderRecord> {
    const created = await call<OrderRecord>(ordersPost, branchId ? admin : captura, {
      branchId,
      body: orderBody(extra),
    });
    expect(created.status).toBe(200);
    return created.body;
  }

  async function createOrder(extra: Json = {}, branchId?: string): Promise<OrderRecord> {
    const draft = await draftOrder(extra, branchId);
    const confirmed = await act<OrderRecord>(orderConfirmPost, draft.id, {}, admin, branchId);
    expect(confirmed.status).toBe(200);
    return confirmed.body;
  }

  async function readOrder(id: string): Promise<OrderRecord> {
    const result = await call<OrderRecord>(orderGet, admin, { id });
    expect(result.status).toBe(200);
    return result.body;
  }

  function reportBody(extra: Json = {}): Json {
    return { workDone: "Cambio de sello", result: "terminado", lines: [], ...extra };
  }

  function draftReport(orderId: string, extra: Json = {}, session = captura) {
    return call<ReportRecord>(reportsPost, session, { id: orderId, body: reportBody(extra) });
  }

  async function createReport(orderId: string, extra: Json = {}): Promise<ReportRecord> {
    const created = await draftReport(orderId, extra);
    expect(created.status).toBe(200);
    const confirmed = await act<ReportRecord>(reportConfirmPost, created.body.id);
    expect(confirmed.status).toBe(200);
    return confirmed.body;
  }

  const DELIVERY = { invoiceRef: "F-100", deliveryMethod: "Recoge el cliente" };

  function deliver(orderId: string, extra: Json = {}, session = admin) {
    return act<OrderRecord>(deliveryPost, orderId, { ...DELIVERY, ...extra }, session);
  }

  /** Orden confirmada con un reporte `terminado`. */
  async function finishedOrder(): Promise<{ order: OrderRecord; report: ReportRecord }> {
    const order = await createOrder();
    return { order, report: await createReport(order.id) };
  }

  async function movement(
    type: string,
    folio: string,
    quantity: string,
    extra: Json = {},
  ): Promise<MovementRecord> {
    const costs = type === "entrada" || extra.adjustmentDirection === "aumento";
    const created = await call<MovementRecord>(movementsPost, almacen, {
      body: {
        movementType: type,
        reasonId: reasons.get("0003"),
        warehouseId: warehouse,
        originType: "repair",
        originFolio: folio,
        lines: [{ productId: product, quantity, ...(costs ? { unitCost: "2" } : {}) }],
        ...extra,
      },
    });
    expect(created.status).toBe(200);
    const confirmed = await act<MovementRecord>(movementConfirmPost, created.body.id, {}, almacen);
    expect(confirmed.status).toBe(200);
    return confirmed.body;
  }

  async function voidMovement(id: string): Promise<void> {
    expect((await act(movementVoidPost, id, { reason: "Corrección" }, almacen)).status).toBe(200);
  }

  async function balance(): Promise<string | undefined> {
    const rows = await sqlMigrator<{ quantity: string }[]>`
      select quantity from inventory_balances where product_id = ${product}::uuid
    `;
    return rows[0]?.quantity;
  }

  async function reconciliation(query = "", session = admin): Promise<ReconciliationItem[]> {
    const items: ReconciliationItem[] = [];
    let cursor: string | null = null;
    do {
      const page: Reply<Page<ReconciliationItem>> = await call(reconciliationGet, session, {
        query: `from=${dateOf(-1)}&to=${dateOf(1)}&limit=100&${query}${cursor ? `&cursor=${cursor}` : ""}`,
      });
      expect(page.status).toBe(200);
      items.push(...page.body.items);
      cursor = page.body.next_cursor;
    } while (cursor);
    return items;
  }

  async function reconciled(orderId: string): Promise<ReconciliationItem | undefined> {
    return (await reconciliation()).find((item) => item.orderId === orderId);
  }

  async function auditOf(entityId: string) {
    return sqlMigrator<{ action: string; reason: string | null; metadata: Json | null }[]>`
      select action, reason, metadata from audit_logs
      where entity_id = ${entityId}::uuid order by created_at, id
    `;
  }

  function asApp(
    session: Session,
    run: (tx: Parameters<Parameters<typeof sqlApp.begin>[1]>[0]) => Promise<unknown>,
  ) {
    return sqlApp.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${session.userId}, true)`;
      await tx`select set_config('app.tenant_id', ${session.tenantId}, true)`;
      await run(tx);
    });
  }

  async function waitForLock(fragment: string): Promise<void> {
    await vi.waitFor(
      async () => {
        const waiting = await sqlSuper<{ total: number }[]>`
          select count(*)::int as total from pg_stat_activity
          where wait_event_type = 'Lock' and query like ${`%${fragment}%`}
        `;
        expect(waiting[0]?.total).toBeGreaterThan(0);
      },
      { timeout: 10_000, interval: 50 },
    );
  }

  function listConfirmed(session: Session, input: Partial<{ from: string; to: string }> = {}) {
    return runInTenantTx(
      {
        requestId: uuidv7(),
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.session.use",
      },
      "core.session.use",
      async (tx, context) => {
        const items = [];
        let cursor: string | undefined;
        do {
          const page = await RepairsService.listConfirmedOrders(tx, context, {
            confirmedFrom: input.from ?? dateOf(-1),
            confirmedTo: input.to ?? dateOf(1),
            limit: 10,
            cursor,
          });
          items.push(...page.items);
          cursor = page.next_cursor ?? undefined;
        } while (cursor);
        return items;
      },
    );
  }

  beforeAll(async () => {
    admin = await createAdmin("RPA");
    adminB = await createAdmin("RPB");
    const initial = await sqlMigrator<{ status: string }[]>`
      select status from tenant_modules
      where tenant_id = ${admin.tenantId}::uuid and module_key = 'repairs'
    `;
    expect(initial[0]?.status).toBe("inactivo");
    expect((await call(ordersGet, admin)).status).toBe(403);
    for (const session of [admin, adminB]) {
      for (const moduleKey of ["partners", "catalog", "inventory", "repairs"]) {
        expect(await setModule(session, moduleKey, "activo")).toBe(200);
      }
      for (const [documentType, prefix] of [
        ["repair_order", "OR"],
        ["repair_report", "RT"],
        ["inventory_in", "EN"],
        ["inventory_out", "SA"],
        ["inventory_adjustment", "AJ"],
        ["inventory_reversal", "CM"],
      ]) {
        const series = await call(seriesPost, session, {
          body: { branchId: session.branchId, documentType, prefix, padLength: 6 },
        });
        expect(series.status).toBe(200);
      }
    }
    captura = await createUser("captura");
    almacen = await createUser("almacen");
    tecnico = await createUser("tecnico_campo");
    lectura = await createUser("solo_lectura");

    const branch = await call<{ id: string }>(branchPost, admin, {
      body: { code: "NTE", name: "Norte" },
    });
    expect(branch.status).toBe(200);
    north = branch.body.id;
    await sqlMigrator`
      insert into user_branches (tenant_id, user_id, branch_id, created_by, created_at)
      values (${admin.tenantId}::uuid, ${admin.userId}::uuid, ${north}::uuid, ${admin.userId}::uuid, now())
      on conflict do nothing
    `;

    const listed = await call<{ items: Array<{ id: string; code: string }> }>(reasonsGet, admin);
    for (const reason of listed.body.items) {
      reasons.set(reason.code, reason.id);
    }
    const created = await call<{ id: string }>(warehousesPost, admin, {
      body: { code: "CEN", name: "Central" },
    });
    warehouse = created.body.id;
    const assigned = await call(warehouseUsersPut, admin, {
      method: "PUT",
      id: warehouse,
      body: { userIds: [almacen.userId] },
    });
    expect(assigned.status).toBe(200);
    product = await createItem("producto");
    product2 = await createItem("producto");
    party = await createParty();
    // Existencia inicial, sin relación con ninguna orden.
    await movement("entrada", "", "1000", { originType: "interno", originFolio: null });
  }, 90_000);

  afterAll(async () => {
    await sqlApp.end({ timeout: 5 });
    await sqlMigrator.end({ timeout: 5 });
    await sqlSuper.end({ timeout: 5 });
    await closeDb();
    await closeValkey();
  });

  it("FORCE RLS en las cuatro tablas y sin privilegios de borrado para erp_app", async () => {
    const rows = await sqlApp<
      { relname: string; forced: boolean; deletes: boolean; truncates: boolean; owner: boolean }[]
    >`
      select c.relname, c.relrowsecurity and c.relforcerowsecurity as forced,
             has_table_privilege(c.oid, 'DELETE') as deletes,
             has_table_privilege(c.oid, 'TRUNCATE') as truncates,
             pg_get_userbyid(c.relowner) = current_user as owner
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname in ${sqlApp(TABLES)}
    `;
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row).toMatchObject({ forced: true, deletes: false, truncates: false, owner: false });
      await expect(sqlApp`delete from ${sqlApp(row.relname)}`).rejects.toThrow(/permission denied/);
      await expect(sqlApp`truncate ${sqlApp(row.relname)}`).rejects.toThrow(/permission denied/);
    }
  });

  it("los 13 permisos quedan asignados por rol semilla según SPEC §3.3", async () => {
    const rows = await sqlMigrator<{ code: string; permissions: string[] | null }[]>`
      select r.code,
             array_agg(rp.permission_code order by rp.permission_code)
               filter (where rp.permission_code like 'repairs.%') as permissions
      from roles r left join role_permissions rp on rp.role_id = r.id
      where r.tenant_id = ${admin.tenantId}::uuid and r.is_seed
      group by r.code
    `;
    const of = (code: string) => rows.find((row) => row.code === code)?.permissions ?? null;
    expect(REPAIRS_PERMISSIONS).toHaveLength(13);
    expect(of("company_admin")).toEqual([...REPAIRS_PERMISSIONS].sort());
    expect(of("captura")).toEqual([
      "repairs.orders.draft",
      "repairs.orders.read",
      "repairs.reports.draft",
      "repairs.reports.read",
    ]);
    expect(of("almacen")).toBeNull();
    expect(of("tecnico_campo")).toBeNull();
    expect(of("solo_lectura")).toEqual([
      "repairs.orders.read",
      "repairs.reconciliation.read",
      "repairs.reports.read",
    ]);
  });

  it("la navegación muestra Reparaciones solo con el módulo activo y un permiso de lectura", () => {
    const shows = (permission: string, status: string) =>
      visibleNav(["core.session.use", permission], [{ moduleKey: "repairs", status }]).some(
        (item) => item.label === "Reparaciones",
      );
    for (const permission of [
      "repairs.orders.read",
      "repairs.reports.read",
      "repairs.reconciliation.read",
    ]) {
      expect(shows(permission, "activo")).toBe(true);
      expect(shows(permission, "inactivo")).toBe(false);
    }
    expect(shows("repairs.orders.draft", "activo")).toBe(false);
  });

  it("flujo principal: orden, salida manual, dos reportes, entrega y conciliación", async () => {
    const created = await call<OrderRecord>(ordersPost, captura, {
      body: orderBody({ brand: "ACME", model: "X1", serialNumber: "S-1" }),
    });
    expect(created.status).toBe(200);
    expect(created.body).toMatchObject({
      status: "borrador",
      folio: null,
      confirmedAt: null,
      progress: null,
      brand: "ACME",
      model: "X1",
      serialNumber: "S-1",
    });
    const id = created.body.id;
    expect((await act(orderConfirmPost, id, {}, captura)).status).toBe(403);
    const confirmed = await act<OrderRecord>(orderConfirmPost, id);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body).toMatchObject({ status: "confirmado", progress: "sin_reporte" });
    expect(confirmed.body.folio).toMatch(/^OR-[0-9]{6}$/);
    expect(Math.abs(Date.now() - Date.parse(confirmed.body.confirmedAt ?? ""))).toBeLessThan(60_000);

    const exit = await movement("salida", confirmed.body.folio ?? "", "2");
    const stock = await balance();

    const draft = await draftReport(id, {
      result: "pendiente",
      lines: [{ itemId: product, quantity: "1.50" }],
    });
    expect(draft.status).toBe(200);
    expect(draft.body).toMatchObject({ status: "borrador", folio: null });
    expect(draft.body.lines[0]?.quantity).toBe("1.50");
    expect((await act(reportConfirmPost, draft.body.id, {}, captura)).status).toBe(403);
    const first = await act<ReportRecord>(reportConfirmPost, draft.body.id);
    expect(first.body.folio).toMatch(/^RT-[0-9]{6}$/);
    expect(first.body.lines[0]).toMatchObject({ sku: "RP-1", unitCode: "PZA", quantity: "1.50" });
    expect((await readOrder(id)).progress).toBe("pendiente");
    expect(await reconciled(id)).toMatchObject({ result: "con_diferencia" });

    const second = await createReport(id, { lines: [{ itemId: product, quantity: "0.5" }] });
    expect(second.folio).not.toBe(first.body.folio);
    expect(await readOrder(id)).toMatchObject({ status: "confirmado", progress: "terminada" });
    const reports = await call<Page<ReportRecord>>(orderReportsGet, lectura, { id });
    expect(reports.body.items.map((item) => item.folio)).toEqual([second.folio, first.body.folio]);

    expect((await deliver(id, {}, captura)).status).toBe(403);
    const delivered = await deliver(id);
    expect(delivered.status).toBe(200);
    expect(delivered.body).toMatchObject({
      status: "confirmado",
      progress: "entregada",
      delivery: DELIVERY,
    });
    expect(
      Math.abs(Date.now() - Date.parse(delivered.body.delivery?.deliveredAt ?? "")),
    ).toBeLessThan(60_000);
    // Entregada sigue en la conciliación, y nada de este módulo movió existencia.
    expect(await reconciled(id)).toMatchObject({
      result: "conciliada",
      movementFolios: [exit.folio],
      products: [{ itemId: product, sku: "RP-1" }],
    });
    expect(await balance()).toBe(stock);
  });

  it("orden: mínimos, cliente y sucursal", async () => {
    const status = async (extra: Json) =>
      (await call(ordersPost, captura, { body: orderBody(extra) })).status;
    expect(await status({})).toBe(200);
    expect(await status({ partyId: null })).toBe(400);
    expect(await status({ equipmentDescription: "  " })).toBe(400);
    expect(await status({ equipmentDescription: undefined })).toBe(400);
    expect(await status({ reportedIssue: " " })).toBe(400);
    expect(await status({ reportedIssue: undefined })).toBe(400);
    expect(await status({ confirmedAt: "2020-01-01" })).toBe(400);
    expect(await status({ partyId: uuidv7() })).toBe(404);
    expect(await status({ partyId: await createParty(admin, false) })).toBe(404);
    expect(await status({ partyId: await createParty(adminB) })).toBe(404);

    const body = orderBody();
    expect((await call(ordersPost, captura, { body, branchId: null })).status).toBe(400);
    expect((await call(ordersPost, captura, { body, branchId: north })).status).toBe(403);

    const draft = await draftOrder({ serialNumber: "S-9" });
    const patch = (session: Session, extra: Json, branchId?: string) =>
      call<OrderRecord>(orderPatch, session, {
        method: "PATCH",
        id: draft.id,
        branchId,
        body: orderBody(extra),
      });
    // Un borrador no pertenece a quien lo creó.
    expect((await patch(admin, { brand: "Otra" })).body).toMatchObject({
      brand: "Otra",
      serialNumber: null,
    });
    // La sucursal del documento manda, aunque la cuenta tenga asignada la otra.
    expect((await patch(admin, {}, north)).status).toBe(409);
    expect((await act(orderConfirmPost, draft.id, {}, admin, north)).status).toBe(409);
    expect((await act(orderConfirmPost, draft.id)).status).toBe(200);
  });

  it("orden confirmada: no se edita ni se descarta; anular exige motivo y no se repite", async () => {
    const order = await createOrder();
    const edited = await call(orderPatch, admin, { method: "PATCH", id: order.id, body: orderBody() });
    expect(edited.status).toBe(409);
    expect((await act(orderDiscardPost, order.id)).status).toBe(409);
    expect((await act(orderConfirmPost, order.id)).status).toBe(409);
    expect((await act(orderVoidPost, order.id, { reason: " " })).status).toBe(400);
    const voided = await act<OrderRecord>(orderVoidPost, order.id, { reason: "Error" });
    expect(voided.body).toMatchObject({ status: "anulado", folio: order.folio, progress: null });
    expect((await act(orderVoidPost, order.id, { reason: "Otra vez" })).status).toBe(409);
  });

  it("reporte: solo sobre una orden confirmada y sin entregar", async () => {
    const draft = await draftOrder();
    expect((await draftReport(draft.id)).status).toBe(409);
    expect((await act(orderDiscardPost, draft.id)).status).toBe(200);
    expect((await draftReport(draft.id)).status).toBe(409);

    // El borrador de una orden que después se anula solo se puede descartar.
    const voided = await createOrder();
    const orphan = (await draftReport(voided.id)).body;
    expect((await act(orderVoidPost, voided.id, { reason: "Baja" })).status).toBe(200);
    expect((await draftReport(voided.id)).status).toBe(409);
    expect(
      (await call(reportPatch, captura, { method: "PATCH", id: orphan.id, body: reportBody() })).status,
    ).toBe(409);
    expect((await act(reportConfirmPost, orphan.id)).status).toBe(409);
    expect((await act(reportDiscardPost, orphan.id)).body.status).toBe("descartado");

    const { order } = await finishedOrder();
    // Un `terminado` no impide otro reporte, y manda el confirmado más reciente.
    await createReport(order.id, { result: "pendiente" });
    expect((await readOrder(order.id)).progress).toBe("pendiente");
    await createReport(order.id);
    expect((await deliver(order.id)).status).toBe(200);
    expect((await draftReport(order.id)).status).toBe(409);
  });

  it("reporte: datos para confirmar, partidas y cantidades de 000A §5.1", async () => {
    const order = await createOrder();
    const status = async (extra: Json) => (await draftReport(order.id, extra)).status;
    for (const quantity of ["0", "-1", "1.1234567", "1e3", "01", "", "1,000", "1000000000000"]) {
      expect([quantity, await status({ lines: [{ itemId: product, quantity }] })]).toEqual([quantity, 400]);
    }
    expect(await status({ lines: [{ itemId: product, quantity: 1 }] })).toBe(400);
    expect(await status({ lines: [{ itemId: uuidv7(), quantity: "1" }] })).toBe(404);
    const unconfirmed = await createItem("producto", false);
    expect(await status({ lines: [{ itemId: unconfirmed, quantity: "1" }] })).toBe(404);
    expect(await status({ result: "otro" })).toBe(400);
    expect(await status({ confirmedAt: "2020-01-01" })).toBe(400);

    const service = await createItem("servicio");
    const draft = await draftReport(order.id, {
      workDone: null,
      result: null,
      lines: [{ itemId: service, quantity: "0.000001" }],
    });
    expect(draft.status).toBe(200);
    const id = draft.body.id;
    const patch = (extra: Json) =>
      call<ReportRecord>(reportPatch, captura, { method: "PATCH", id, body: reportBody(extra) });
    for (const missing of [{ workDone: null }, { workDone: "  " }, { result: null }]) {
      expect((await patch(missing)).status).toBe(200);
      expect((await act(reportConfirmPost, id)).status).toBe(400);
      expect((await call<ReportRecord>(reportGet, admin, { id })).body).toMatchObject({
        status: "borrador",
        folio: null,
      });
    }
    const replaced = await patch({ lines: [{ itemId: product2, quantity: "2" }] });
    expect(replaced.body.lines.map((line) => [line.itemId, line.quantity])).toEqual([[product2, "2"]]);
    // Sin partidas también se confirma.
    expect((await patch({ lines: [] })).body.lines).toEqual([]);
    expect((await act(reportConfirmPost, id)).status).toBe(200);
    expect((await patch({})).status).toBe(409);
    expect((await act(reportDiscardPost, id)).status).toBe(409);
    expect((await act(reportConfirmPost, id)).status).toBe(409);
  });

  it("cliente y artículo se comprueban otra vez al confirmar", async () => {
    const leaving = await createParty();
    const draft = await draftOrder({ partyId: leaving });
    expect((await act(partyVoidPost, leaving, { reason: "Duplicado" })).status).toBe(200);
    expect((await act(orderConfirmPost, draft.id)).status).toBe(404);
    expect(await readOrder(draft.id)).toMatchObject({ status: "borrador", folio: null });

    const order = await createOrder();
    const item = await createItem("producto");
    const report = (await draftReport(order.id, { lines: [{ itemId: item, quantity: "1" }] })).body;
    expect((await act(itemVoidPost, item, { reason: "Obsoleto" })).status).toBe(200);
    expect((await act(reportConfirmPost, report.id)).status).toBe(404);
    expect((await call<ReportRecord>(reportGet, admin, { id: report.id })).body.status).toBe("borrador");
  });

  it("entrega: solo una orden terminada, sin borradores, con factura y medio, y sin fecha enviada", async () => {
    const draft = await draftOrder();
    expect((await deliver(draft.id)).status).toBe(409);
    const order = await createOrder();
    expect((await deliver(order.id)).status).toBe(409);
    await createReport(order.id, { result: "pendiente" });
    expect((await deliver(order.id)).status).toBe(409);
    await createReport(order.id);

    const pending = (await draftReport(order.id)).body;
    expect((await readOrder(order.id)).hasDraftReports).toBe(true);
    const blocked = await deliver(order.id);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error?.message).toContain("borrador");
    expect((await act(reportDiscardPost, pending.id)).status).toBe(200);

    for (const extra of [
      { invoiceRef: " " },
      { invoiceRef: undefined },
      { deliveryMethod: " " },
      { deliveryMethod: undefined },
      { deliveredAt: "2026-01-01T00:00:00Z" },
    ]) {
      expect((await deliver(order.id, extra)).status).toBe(400);
    }
    expect((await readOrder(order.id)).delivery).toBeNull();
    expect((await deliver(order.id)).status).toBe(200);
    expect((await deliver(order.id)).status).toBe(409);

    // Una factura puede cubrir varias órdenes.
    const other = await finishedOrder();
    expect((await deliver(other.order.id)).body.delivery?.invoiceRef).toBe(DELIVERY.invoiceRef);
  });

  it("corregir una entrega: se anula con motivo, conserva su fecha y la nueva lleva la suya", async () => {
    const { order, report } = await finishedOrder();
    expect((await act(deliveryVoidPost, order.id, { reason: "Nada" })).status).toBe(409);
    const first = (await deliver(order.id)).body.delivery;
    expect((await act(reportVoidPost, report.id, { reason: "Error" })).status).toBe(409);
    const rejected = await act(orderVoidPost, order.id, { reason: "Error" });
    expect(rejected.status).toBe(409);
    expect(rejected.body.error?.message).toContain("entrega vigente");
    expect(rejected.body.error?.message).toContain(report.folio);

    expect((await act(deliveryVoidPost, order.id, { reason: " " })).status).toBe(400);
    const voided = await act<OrderRecord>(deliveryVoidPost, order.id, { reason: "Factura errónea" });
    expect(voided.body).toMatchObject({ progress: "terminada", delivery: null });
    expect((await act(deliveryVoidPost, order.id, { reason: "Otra vez" })).status).toBe(409);
    const second = (await deliver(order.id, { invoiceRef: "F-101" })).body.delivery;
    expect(Date.parse(second?.deliveredAt ?? "")).toBeGreaterThan(Date.parse(first?.deliveredAt ?? ""));
    const rows = await sqlMigrator<{ id: string; delivered_at: Date; voided: boolean }[]>`
      select id, delivered_at, voided_at is not null as voided from repair_deliveries
      where order_id = ${order.id}::uuid order by delivered_at
    `;
    expect(rows.map((row) => [row.id, row.voided])).toEqual([
      [first?.id, true],
      [second?.id, false],
    ]);
    expect(new Date(rows[0]?.delivered_at ?? 0).toISOString()).toBe(
      new Date(first?.deliveredAt ?? 1).toISOString(),
    );

    // Sin entrega vigente, el reporte ya se puede anular.
    expect((await act(deliveryVoidPost, order.id, { reason: "Regresó" })).status).toBe(200);
    expect((await act(reportVoidPost, report.id, { reason: "Error" })).status).toBe(200);
    expect((await readOrder(order.id)).progress).toBe("sin_reporte");
  });

  it("descartar y anular dejan bitácora, no borran la fila y no guardan el medio de entrega", async () => {
    const { order, report } = await finishedOrder();
    const draft = await draftOrder();
    const draftOfReport = (await draftReport(order.id)).body;
    expect((await act(orderDiscardPost, draft.id)).body).toMatchObject({ status: "descartado", folio: null });
    expect((await act(orderConfirmPost, draft.id)).status).toBe(409);
    expect((await act(reportDiscardPost, draftOfReport.id)).status).toBe(200);
    const method = "Chofer Juan Pérez";
    const delivery = (await deliver(order.id, { deliveryMethod: method })).body.delivery;
    const deliveryId = delivery?.id ?? "";
    expect((await act(deliveryVoidPost, order.id, { reason: "Factura errónea" })).status).toBe(200);
    expect((await act(reportVoidPost, report.id, { reason: "" })).status).toBe(400);
    expect((await act(reportVoidPost, report.id, { reason: "Error de captura" })).status).toBe(200);
    expect((await act(orderVoidPost, order.id, { reason: "Cancelada" })).status).toBe(200);

    const actions = async (id: string) => (await auditOf(id)).map((row) => row.action);
    expect(await actions(draft.id)).toEqual(["repair_order.created", "repair_order.discarded"]);
    expect(await actions(draftOfReport.id)).toEqual(["repair_report.created", "repair_report.discarded"]);
    expect((await auditOf(order.id)).at(-1)).toMatchObject({
      action: "repair_order.voided",
      reason: "Cancelada",
    });
    expect((await auditOf(report.id)).at(-1)).toMatchObject({
      action: "repair_report.voided",
      reason: "Error de captura",
    });
    const audit = await auditOf(deliveryId);
    expect(audit).toMatchObject([
      { action: "repair_delivery.created", metadata: { invoiceRef: DELIVERY.invoiceRef } },
      { action: "repair_delivery.voided", reason: "Factura errónea" },
    ]);
    expect(JSON.stringify(audit)).not.toContain(method);

    const rows = await sqlMigrator<{ status: string }[]>`
      select status from repair_orders where id in (${draft.id}::uuid, ${order.id}::uuid)
      union all
      select status from repair_reports where id in (${report.id}::uuid, ${draftOfReport.id}::uuid)
    `;
    expect(rows.map((row) => row.status).sort()).toEqual([
      "anulado",
      "anulado",
      "descartado",
      "descartado",
    ]);
  });

  it("la base impide reescribir una orden, un reporte, sus partidas y una entrega", async () => {
    const order = await createOrder();
    const report = await createReport(order.id, { lines: [{ itemId: product, quantity: "1" }] });
    expect((await deliver(order.id)).status).toBe(200);
    const fails = (run: Parameters<typeof asApp>[1]) => expect(asApp(admin, run)).rejects;
    await fails((tx) => tx`update repair_orders set brand = 'x' where id = ${order.id}::uuid`).toThrow(
      /invalid repair document transition/,
    );
    await fails((tx) => tx`update repair_orders set status = 'anulado' where id = ${order.id}::uuid`).toThrow(
      /void requires a reason/,
    );
    await fails(async (tx) => {
      await tx`select set_config('app.void_reason', 'x', true)`;
      await tx`update repair_orders set status = 'anulado', folio = 'X-1' where id = ${order.id}::uuid`;
    }).toThrow(/void cannot rewrite/);
    await fails((tx) => tx`update repair_reports set work_done = 'x' where id = ${report.id}::uuid`).toThrow(
      /invalid repair document transition/,
    );
    await fails(
      (tx) => tx`update repair_report_lines set quantity = 9 where report_id = ${report.id}::uuid`,
    ).toThrow(/repair lines locked/);
    await fails(
      (tx) => tx`update repair_deliveries set invoice_ref = 'x' where order_id = ${order.id}::uuid`,
    ).toThrow(/repair delivery locked/);
    await fails(
      (tx) => tx`update repair_deliveries set delivered_at = now() where order_id = ${order.id}::uuid`,
    ).toThrow(/repair delivery locked/);
    await fails(
      (tx) => tx`update repair_deliveries set voided_at = now() where order_id = ${order.id}::uuid`,
    ).toThrow(/void requires a reason/);
    expect((await act(deliveryVoidPost, order.id, { reason: "Error" })).status).toBe(200);
    await fails(async (tx) => {
      await tx`select set_config('app.void_reason', 'x', true)`;
      await tx`update repair_deliveries set voided_at = null where order_id = ${order.id}::uuid`;
    }).toThrow(/repair delivery locked/);
  });

  it("anular una orden con Almacén activo: exige anular antes reportes y movimientos vigentes", async () => {
    const { order, report } = await finishedOrder();
    const exit = await movement("salida", order.folio ?? "", "1");
    const voidIt = () => act(orderVoidPost, order.id, { reason: "Cancelada" });
    const both = await voidIt();
    expect(both.status).toBe(409);
    expect(both.body.error?.message).toContain(report.folio);
    expect(both.body.error?.message).toContain(exit.folio);
    expect((await act(reportVoidPost, report.id, { reason: "Error" })).status).toBe(200);
    expect((await voidIt()).status).toBe(409);
    await voidMovement(exit.id);
    // El contra-movimiento queda confirmado, pero no es vigente.
    expect((await voidIt()).status).toBe(200);
  });

  it("con Almacén inactivo: anular no consulta movimientos y la conciliación se rechaza", async () => {
    const order = await createOrder();
    await movement("salida", order.folio ?? "", "1");
    const withReport = await finishedOrder();
    const spy = vi.spyOn(InventoryService, "listMovementsByOrigin");
    try {
      expect(await setModule(admin, "inventory", "inactivo")).toBe(200);
      expect((await act(orderVoidPost, order.id, { reason: "Cancelada" })).status).toBe(200);
      expect((await act(orderVoidPost, withReport.order.id, { reason: "Cancelada" })).status).toBe(409);
      const rejected = await call(reconciliationGet, admin, { query: `from=${dateOf()}&to=${dateOf()}` });
      expect(rejected.status).toBe(409);
      expect(rejected.body.error?.message).toContain("Almacén no está activo");
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      expect(await setModule(admin, "inventory", "activo")).toBe(200);
    }
  });

  it("dos sucursales con el mismo prefijo: el folio repetido no se confirma y la serie no avanza", async () => {
    await createOrder();
    const order = await draftOrder({}, north);
    // Sin serie en Norte tampoco se confirma.
    expect((await act(orderConfirmPost, order.id, {}, admin, north)).status).toBe(409);
    const series = await call<{ id: string }>(seriesPost, admin, {
      branchId: north,
      body: { branchId: north, documentType: "repair_order", prefix: "OR", padLength: 6 },
    });
    expect(series.status).toBe(200);
    const rejected = await act(orderConfirmPost, order.id, {}, admin, north);
    expect(rejected.status).toBe(409);
    expect(rejected.body.error?.message).toContain("prefijo");
    const next = await sqlMigrator<{ next_number: string }[]>`
      select next_number::text as next_number from folio_series where id = ${series.body.id}::uuid
    `;
    expect(next[0]?.next_number).toBe("1");
    expect((await readOrder(order.id)).status).toBe("borrador");

    const changed = await call(seriesPatch, admin, {
      method: "PATCH",
      id: series.body.id,
      branchId: north,
      body: { prefix: "ORN", padLength: 6, status: "activa" },
    });
    expect(changed.status).toBe(200);
    const confirmed = await act<OrderRecord>(orderConfirmPost, order.id, {}, admin, north);
    expect(confirmed.body.folio).toBe("ORN-000001");

    // Norte no tiene serie de reportes: el reporte sigue en borrador.
    const report = await call<ReportRecord>(reportsPost, admin, {
      id: order.id,
      branchId: north,
      body: reportBody(),
    });
    expect(report.body.branchId).toBe(north);
    expect((await act(reportConfirmPost, report.body.id, {}, admin, north)).status).toBe(409);
    expect((await call<ReportRecord>(reportGet, admin, { id: report.body.id })).body.status).toBe("borrador");
  });

  it("conciliación: iguales, con diferencia, entradas que restan, anulados y otros módulos", async () => {
    const order = await createOrder();
    const folio = order.folio ?? "";
    expect(await reconciled(order.id)).toMatchObject({ result: "conciliada", products: [] });

    const before = await balance();
    const report = await createReport(order.id, { lines: [{ itemId: product, quantity: "3" }] });
    expect(await reconciled(order.id)).toMatchObject({
      result: "con_diferencia",
      products: [{ sku: "RP-1", used: "3", net: "0", difference: "3" }],
    });
    expect(await balance()).toBe(before);

    const exit = await movement("salida", folio, "5");
    const entry = await movement("entrada", folio, "2.0");
    const matched = await reconciled(order.id);
    expect(matched).toMatchObject({
      result: "conciliada",
      movementFolios: [exit.folio, entry.folio],
      adjustmentFolios: [],
    });
    expect(Number(matched?.products[0]?.net)).toBe(3);
    expect(JSON.stringify(matched)).not.toMatch(/cost|amount|party|invoice/i);

    // Un movimiento anulado y su contra-movimiento no cuentan.
    const extra = await movement("salida", folio, "4");
    expect((await reconciled(order.id))?.result).toBe("con_diferencia");
    await voidMovement(extra.id);
    expect((await reconciled(order.id))?.result).toBe("conciliada");
    // El mismo folio con origen de otro módulo no entra.
    await movement("salida", folio, "7", { originType: "field_service" });
    expect((await reconciled(order.id))?.result).toBe("conciliada");

    // Un reporte anulado deja de sumar; lo que salió cuenta con uso cero.
    expect((await act(reportVoidPost, report.id, { reason: "Error" })).status).toBe(200);
    expect(await reconciled(order.id)).toMatchObject({
      result: "con_diferencia",
      products: [{ itemId: product, sku: "RP-1", used: "0" }],
    });

    // Anulada desaparece, aunque después reciba un movimiento con su folio.
    const cancelled = await createOrder();
    expect((await act(orderVoidPost, cancelled.id, { reason: "Baja" })).status).toBe(200);
    await movement("salida", cancelled.folio ?? "", "1");
    expect(await reconciled(cancelled.id)).toBeUndefined();
    expect(await reconciled((await draftOrder()).id)).toBeUndefined();
  });

  it("conciliación: una entrada sin salida deja un neto negativo menor que uno", async () => {
    const order = await createOrder();
    await movement("entrada", order.folio ?? "", "0.5");
    expect(await reconciled(order.id)).toMatchObject({
      result: "con_diferencia",
      products: [{ used: "0", net: "-0.5", difference: "0.5" }],
    });
  });

  it("conciliación: un ajuste vigente no se suma y deja la orden por revisar", async () => {
    const order = await createOrder();
    const folio = order.folio ?? "";
    await createReport(order.id, { lines: [{ itemId: product, quantity: "2" }] });
    await movement("salida", folio, "2");
    expect((await reconciled(order.id))?.result).toBe("conciliada");
    const adjustment = await movement("ajuste", folio, "1", { adjustmentDirection: "disminucion" });
    const review = await reconciled(order.id);
    expect(review).toMatchObject({
      result: "por_revisar",
      adjustmentFolios: [adjustment.folio],
      products: [{ used: "2", net: "2", difference: "0" }],
    });
    expect(review?.movementFolios).not.toContain(adjustment.folio);
    await voidMovement(adjustment.id);
    expect(await reconciled(order.id)).toMatchObject({ result: "conciliada", adjustmentFolios: [] });
  });

  it("conciliación: un servicio no se compara, tampoco si después se anula en Catálogo", async () => {
    const service = await createItem("servicio");
    const order = await createOrder();
    await createReport(order.id, {
      lines: [
        { itemId: product, quantity: "1" },
        { itemId: service, quantity: "2" },
      ],
    });
    await movement("salida", order.folio ?? "", "1");
    expect((await reconciled(order.id))?.result).toBe("conciliada");
    expect((await act(itemVoidPost, service, { reason: "Obsoleto" })).status).toBe(200);
    const result = await reconciled(order.id);
    expect(result).toMatchObject({ result: "conciliada", products: [{ itemId: product }] });
    expect(result?.products).toHaveLength(1);
    const used = (await listConfirmed(admin)).find((item) => item.orderId === order.id)?.usedItems ?? [];
    expect(used.map((item) => [item.itemType, item.quantity])).toEqual([
      ["producto", "1"],
      ["servicio", "2"],
    ]);
  });

  it("conciliación: filtros, paginación y consulta solo por servicios públicos", async () => {
    const spy = vi.spyOn(InventoryService, "listMovementsByOrigin");
    let all: ReconciliationItem[];
    try {
      all = await reconciliation();
      expect(spy).toHaveBeenCalledTimes(all.length);
    } finally {
      spy.mockRestore();
    }
    expect(all.length).toBeGreaterThan(3);
    for (const result of ["conciliada", "con_diferencia", "por_revisar"]) {
      const filtered = await reconciliation(`result=${result}`);
      expect(filtered.map((item) => item.orderId)).toEqual(
        all.filter((item) => item.result === result).map((item) => item.orderId),
      );
    }
    const inNorth = await reconciliation(`branchId=${north}`);
    expect(inNorth.length).toBeGreaterThan(0);
    expect(inNorth.every((item) => item.branchId === north)).toBe(true);
    const range = `from=${dateOf(-1)}&to=${dateOf(1)}&limit=2`;
    const page = await call<Page<ReconciliationItem>>(reconciliationGet, admin, { query: range });
    expect(page.body.items.map((item) => item.orderId)).toEqual(all.slice(0, 2).map((item) => item.orderId));
    const next = await call<Page<ReconciliationItem>>(reconciliationGet, admin, {
      query: `${range}&cursor=${page.body.next_cursor}`,
    });
    expect(next.body.items.map((item) => item.orderId)).toEqual(all.slice(2, 4).map((item) => item.orderId));
    for (const query of [
      "",
      `from=${dateOf()}`,
      `from=2026-02-31&to=${dateOf()}`,
      `from=${dateOf(1)}&to=${dateOf()}`,
      `from=${dateOf()}&to=${dateOf()}&result=otro`,
    ]) {
      expect((await call(reconciliationGet, admin, { query })).status).toBe(400);
    }

    // El módulo no nombra tablas de Terceros, Catálogo ni Almacén, ni importa Servicio técnico.
    const root = path.join(process.cwd(), "src", "modules", "repairs");
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((name) =>
      /\.(ts|tsx|sql)$/.test(name),
    );
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const text = readFileSync(path.join(root, file), "utf8");
      expect(text).not.toMatch(
        /\b(from|join|update|into|references)\s+(parties|catalog_\w+|inventory_\w+|warehouses|user_warehouses|movement_reasons|service_\w+)\b/i,
      );
      expect(text).not.toContain("field-service");
    }
  });

  it("listConfirmedOrders: solo confirmadas de sucursales asignadas, sin datos personales ni de entrega", async () => {
    const order = await createOrder();
    await createReport(order.id, { lines: [{ itemId: product, quantity: "1.5" }] });
    await createReport(order.id, { lines: [{ itemId: product, quantity: "0.25" }] });
    expect((await deliver(order.id)).status).toBe(200);
    // Basta el permiso del llamador: Almacén no tiene ninguno de este módulo.
    const items = await listConfirmed(almacen);
    const found = items.find((item) => item.orderId === order.id);
    expect(Object.keys(found ?? {}).sort()).toEqual(["branchId", "confirmedAt", "folio", "orderId", "usedItems"]);
    expect(found?.usedItems).toEqual([
      { itemId: product, itemType: "producto", sku: "RP-1", itemName: "Artículo 1", unitCode: "PZA", quantity: "1.75" },
    ]);
    expect(items.every((item) => item.branchId === admin.branchId)).toBe(true);
    expect((await listConfirmed(admin)).some((item) => item.branchId === north)).toBe(true);
    const states = await sqlMigrator<{ status: string }[]>`
      select distinct status from repair_orders where id in ${sqlMigrator(items.map((item) => item.orderId))}
    `;
    expect(states).toEqual([{ status: "confirmado" }]);
    expect(await listConfirmed(adminB)).toEqual([]);
    expect(await listConfirmed(admin, { from: "2020-01-01", to: "2020-01-31" })).toEqual([]);
    await expect(listConfirmed(admin, { from: dateOf(1), to: dateOf() })).rejects.toMatchObject({ status: 400 });
    await expect(listConfirmed(admin, { from: "hoy" })).rejects.toMatchObject({ status: 400 });
    expect(await setModule(adminB, "repairs", "inactivo")).toBe(200);
    await expect(listConfirmed(adminB)).rejects.toMatchObject({ status: 403 });
    expect((await call(ordersGet, adminB)).status).toBe(403);
    expect(await setModule(adminB, "repairs", "activo")).toBe(200);
  });

  it("folios de origen: Almacén los lista sin permiso de Reparaciones y un borrador no aparece", async () => {
    const pending = await draftOrder();
    const order = await createOrder();
    const listed = await call<Page<{ id: string; folio: string }>>(originFoliosGet, almacen, {
      query: "originType=repair&limit=100",
    });
    expect(listed.status).toBe(200);
    expect(listed.body.items.every((item) => Object.keys(item).sort().join() === "folio,id")).toBe(true);
    expect(listed.body.items.some((item) => item.id === pending.id)).toBe(false);
    expect(listed.body.items.some((item) => item.folio === order.folio)).toBe(true);
    expect((await call(ordersGet, almacen)).status).toBe(403);
    expect((await call(originFoliosGet, tecnico, { query: "originType=repair" })).status).toBe(403);
    expect((await call(originFoliosGet, lectura, { query: "originType=repair" })).status).toBe(403);
    expect((await call(originFoliosGet, almacen, { query: "originType=interno" })).status).toBe(400);
    const other = await call<Page<{ id: string; folio: string }>>(originFoliosGet, adminB, {
      query: "originType=repair&limit=100",
    });
    expect(other.status).toBe(200);
    expect(other.body.items.some((item) => item.folio === order.folio)).toBe(false);
  });

  it("aislamiento: sin permiso, otra empresa, pestaña ajena y sucursal no asignada", async () => {
    const { order } = await finishedOrder();
    const report = (await draftReport(order.id)).body;
    const operation = () => ({ clientOperationId: uuidv7() });
    const reason = () => ({ ...operation(), reason: "No" });
    const range = `from=${dateOf()}&to=${dateOf()}`;
    // Al menos un renglón por permiso de SPEC §3.3.
    const actions: Array<[string, Handler, CallOptions]> = [
      ["orders.read", ordersGet, {}],
      ["orders.read", orderGet, { id: order.id }],
      ["orders.draft", ordersPost, { body: orderBody() }],
      ["orders.draft", orderPatch, { method: "PATCH", id: order.id, body: orderBody() }],
      ["orders.confirm", orderConfirmPost, { id: order.id, body: operation() }],
      ["orders.discard", orderDiscardPost, { id: order.id, body: operation() }],
      ["orders.void", orderVoidPost, { id: order.id, body: reason() }],
      ["reports.read", orderReportsGet, { id: order.id }],
      ["reports.read", reportGet, { id: report.id }],
      ["reports.draft", reportsPost, { id: order.id, body: reportBody() }],
      ["reports.draft", reportPatch, { method: "PATCH", id: report.id, body: reportBody() }],
      ["reports.confirm", reportConfirmPost, { id: report.id, body: operation() }],
      ["reports.discard", reportDiscardPost, { id: report.id, body: operation() }],
      ["reports.void", reportVoidPost, { id: report.id, body: reason() }],
      ["deliveries.confirm", deliveryPost, { id: order.id, body: { ...operation(), ...DELIVERY } }],
      ["deliveries.void", deliveryVoidPost, { id: order.id, body: reason() }],
      ["reconciliation.read", reconciliationGet, { query: range }],
    ];
    expect(new Set(actions.map(([name]) => `repairs.${name}`))).toEqual(new Set(REPAIRS_PERMISSIONS));
    const capturaCan = ["orders.read", "orders.draft", "reports.read", "reports.draft"];
    const lecturaCan = ["orders.read", "reports.read", "reconciliation.read"];
    for (const [name, handler, options] of actions) {
      for (const session of [almacen, tecnico]) {
        expect([name, (await call(handler, session, options)).status]).toEqual([name, 403]);
      }
      if (!capturaCan.includes(name)) {
        expect([name, (await call(handler, captura, options)).status]).toEqual([name, 403]);
      }
      if (!lecturaCan.includes(name)) {
        expect([name, (await call(handler, lectura, options)).status]).toEqual([name, 403]);
      }
      // Pestaña cuya ruta declara otra empresa.
      expect([name, (await call(handler, admin, { ...options, tenantId: adminB.tenantId })).status]).toEqual([
        name,
        403,
      ]);
      // Administración de otra empresa, con el módulo activo y todos los permisos.
      if (options.id || "partyId" in ((options.body ?? {}) as Json)) {
        expect([name, (await call(handler, adminB, options)).status]).toEqual([name, 404]);
      }
    }
    const foreignList = await call<Page<OrderItem>>(ordersGet, adminB);
    expect(foreignList.body.items).toEqual([]);
    expect((await call<ReportRecord>(reportGet, lectura, { id: report.id })).body.status).toBe("borrador");

    // Sucursal no asignada: ni se ve la orden ni se opera con esa cabecera.
    const inNorth = await draftOrder({}, north);
    expect((await call(orderGet, lectura, { id: inNorth.id })).status).toBe(404);
    expect((await call(orderReportsGet, lectura, { id: inNorth.id })).status).toBe(404);
    const patch = { method: "PATCH", id: inNorth.id, body: orderBody() };
    expect((await call(orderPatch, captura, patch)).status).toBe(404);
    expect((await call(orderPatch, captura, { ...patch, branchId: north })).status).toBe(403);
    expect((await act(reportConfirmPost, report.id, {}, admin, null)).status).toBe(400);
    const visible = await call<Page<OrderItem>>(ordersGet, captura, { query: "limit=100" });
    expect(visible.body.items.length).toBeGreaterThan(0);
    expect(visible.body.items.every((item) => item.branchId === admin.branchId)).toBe(true);
    const inReconciliation = await reconciliation("", lectura);
    expect(inReconciliation.every((item) => item.branchId === admin.branchId)).toBe(true);

    await asApp(adminB, async (tx) => {
      for (const table of TABLES) {
        expect(await tx`select 1 from ${tx(table)} where tenant_id = ${admin.tenantId}::uuid`).toHaveLength(0);
      }
    });
    for (const table of TABLES) {
      expect(await sqlApp`select 1 from ${sqlApp(table)}`).toHaveLength(0);
    }
  });

  it("idempotencia: el reintento no repite el efecto, y otro contenido o usuario es conflicto", async () => {
    const twice = async (handler: Handler, id: string, body: Json = {}) => {
      const operation = { clientOperationId: uuidv7(), ...body };
      const first = await act(handler, id, operation);
      const retry = await act(handler, id, operation);
      expect([first.status, retry.status]).toEqual([200, 200]);
      expect(retry.body).toEqual(first.body);
      return first.body;
    };
    const order = await draftOrder();
    await twice(orderConfirmPost, order.id);
    await twice(orderDiscardPost, (await draftOrder()).id);
    const report = (await draftReport(order.id)).body;
    await twice(reportConfirmPost, report.id);
    await twice(reportDiscardPost, (await draftReport(order.id)).body.id);
    const delivered = await twice(deliveryPost, order.id, DELIVERY);
    await twice(deliveryVoidPost, order.id, { reason: "Error" });
    const deliveries = await sqlMigrator<{ id: string }[]>`
      select id from repair_deliveries where order_id = ${order.id}::uuid
    `;
    expect(deliveries.map((row) => row.id)).toEqual([delivered.delivery?.id]);
    await twice(reportVoidPost, report.id, { reason: "Error" });
    await twice(orderVoidPost, order.id, { reason: "Baja" });
    expect((await auditOf(order.id)).map((row) => row.action)).toEqual([
      "repair_order.created",
      "repair_order.confirmed",
      "repair_order.voided",
    ]);

    const { order: other } = await finishedOrder();
    const key = { clientOperationId: uuidv7() };
    expect((await deliver(other.id, key)).status).toBe(200);
    const different = await deliver(other.id, { ...key, invoiceRef: "F-999" });
    expect([different.status, different.body.error?.code]).toEqual([409, "idempotency_conflict"]);
    expect(different.body.delivery).toBeUndefined();

    // Otro usuario con el mismo permiso y el mismo contenido.
    const roles = await sqlMigrator<{ id: string }[]>`
      select id from roles where tenant_id = ${admin.tenantId}::uuid and code = 'company_admin'
    `;
    const created = await call<{ user: { id: string }; temporaryPassword: string }>(userCreatePost, admin, {
      body: {
        login: "admindos",
        displayName: "Segunda administración",
        roleIds: [roles[0]?.id],
        branchIds: [admin.branchId],
      },
    });
    expect(created.status).toBe(200);
    const second = await login({
      rfc: admin.rfc,
      login: "admindos",
      temporaryPassword: created.body.temporaryPassword,
      tenantId: admin.tenantId,
    });
    const foreign = await deliver(other.id, key, { ...admin, ...second, userId: created.body.user.id });
    expect([foreign.status, foreign.body.error?.code]).toEqual([409, "idempotency_conflict"]);
    expect(foreign.body.delivery).toBeUndefined();
  });

  it("en curso responde 409 con Retry-After, y los bloqueos van de orden a reporte y a serie", async () => {
    const order = await createOrder();
    const report = (await draftReport(order.id)).body;
    const key = { clientOperationId: uuidv7() };
    let running: ReturnType<typeof act> | undefined;
    await sqlMigrator.begin(async (tx) => {
      await tx`select 1 from repair_orders where id = ${order.id}::uuid for update`;
      running = act(reportConfirmPost, report.id, key);
      await waitForLock("select id from repair_orders");
      const again = await act(reportConfirmPost, report.id, key);
      expect([again.status, again.body.error?.code]).toEqual([409, "idempotency_in_progress"]);
      expect(again.headers.get("Retry-After")).toBe("1");
      // Espera la orden sin haber tomado el reporte ni la serie.
      const free = await tx`select id from repair_reports where id = ${report.id}::uuid for update nowait`;
      expect(free).toHaveLength(1);
      const series = await tx`
        select id from folio_series
        where tenant_id = ${admin.tenantId}::uuid and document_type = 'repair_report'
        for update nowait
      `;
      expect(series).toHaveLength(1);
    });
    expect((await running)?.status).toBe(200);

    // Con la serie tomada por otro, espera con la orden y el reporte ya bloqueados.
    const second = (await draftReport(order.id)).body;
    await sqlMigrator.begin(async (tx) => {
      await tx`
        select id from folio_series
        where tenant_id = ${admin.tenantId}::uuid and document_type = 'repair_report' for update
      `;
      running = act(reportConfirmPost, second.id);
      await waitForLock("folio_series");
      await expect(
        tx.savepoint((inner) => inner`select id from repair_orders where id = ${order.id}::uuid for update nowait`),
      ).rejects.toThrow(/could not obtain lock/);
      await expect(
        tx.savepoint((inner) => inner`select id from repair_reports where id = ${second.id}::uuid for update nowait`),
      ).rejects.toThrow(/could not obtain lock/);
    });
    expect((await running)?.status).toBe(200);
  });

  it("confirmaciones simultáneas de órdenes y de reportes no repiten folio", async () => {
    const drafts = await Promise.all(Array.from({ length: 4 }, () => draftOrder()));
    const orders = await Promise.all(drafts.map((item) => act(orderConfirmPost, item.id)));
    expect(orders.map((item) => item.status)).toEqual([200, 200, 200, 200]);
    expect(new Set(orders.map((item) => item.body.folio)).size).toBe(4);

    // Dos reportes de la misma orden y dos de órdenes distintas.
    const targets = [drafts[0], drafts[0], drafts[1], drafts[2]];
    const pending = await Promise.all(targets.map((item) => draftReport(item?.id ?? "")));
    const reports = await Promise.all(pending.map((item) => act(reportConfirmPost, item.body.id)));
    expect(reports.map((item) => item.status)).toEqual([200, 200, 200, 200]);
    expect(new Set(reports.map((item) => item.body.folio)).size).toBe(4);
  });

  it("dos entregas simultáneas de la misma orden: solo una termina", async () => {
    for (let round = 0; round < 3; round += 1) {
      const { order } = await finishedOrder();
      const results = await Promise.all([
        deliver(order.id, { invoiceRef: "F-1" }),
        deliver(order.id, { invoiceRef: "F-2" }),
      ]);
      expect(results.map((item) => item.status).sort()).toEqual([200, 409]);
      const rows = await sqlMigrator<{ invoice_ref: string }[]>`
        select invoice_ref from repair_deliveries where order_id = ${order.id}::uuid
      `;
      const winner = results.find((item) => item.status === 200)?.body.delivery?.invoiceRef;
      expect(rows.map((row) => row.invoice_ref)).toEqual([winner]);
    }
  });

  it("confirmar un reporte y anular su orden a la vez: solo una de las dos termina", async () => {
    for (let round = 0; round < 4; round += 1) {
      const order = await createOrder();
      const report = (await draftReport(order.id)).body;
      const confirm = () => act(reportConfirmPost, report.id);
      const cancel = () => act(orderVoidPost, order.id, { reason: "Baja" });
      const [first, second] = await Promise.all(round % 2 === 0 ? [confirm(), cancel()] : [cancel(), confirm()]);
      const [confirmed, voided] = round % 2 === 0 ? [first, second] : [second, first];
      expect([confirmed?.status, voided?.status].sort()).toEqual([200, 409]);
      const finalReport = (await call<ReportRecord>(reportGet, admin, { id: report.id })).body;
      expect([(await readOrder(order.id)).status, finalReport.status]).toEqual(
        confirmed?.status === 200 ? ["confirmado", "confirmado"] : ["anulado", "borrador"],
      );
    }
  });
});
