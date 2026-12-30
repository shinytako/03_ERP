import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as branchPost } from "@/app/api/t/[tenantId]/branches/route";
import { POST as itemConfirmPost } from "@/app/api/t/[tenantId]/catalog/[id]/confirm/route";
import { PATCH as itemPatch } from "@/app/api/t/[tenantId]/catalog/[id]/route";
import { POST as itemVoidPost } from "@/app/api/t/[tenantId]/catalog/[id]/void/route";
import { POST as catalogPost } from "@/app/api/t/[tenantId]/catalog/route";
import { GET as classificationsGet } from "@/app/api/t/[tenantId]/catalog/classifications/route";
import { POST as classificationsPost } from "@/app/api/t/[tenantId]/catalog/classifications/route";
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
import { POST as passwordPost } from "@/app/api/t/[tenantId]/password/change/route";
import { POST as orderConfirmPost } from "@/app/api/t/[tenantId]/manufacturing/orders/[id]/confirm/route";
import { POST as orderDiscardPost } from "@/app/api/t/[tenantId]/manufacturing/orders/[id]/discard/route";
import {
  GET as orderReportsGet,
  POST as reportsPost,
} from "@/app/api/t/[tenantId]/manufacturing/orders/[id]/reports/route";
import {
  GET as orderGet,
  PATCH as orderPatch,
} from "@/app/api/t/[tenantId]/manufacturing/orders/[id]/route";
import { POST as orderVoidPost } from "@/app/api/t/[tenantId]/manufacturing/orders/[id]/void/route";
import {
  GET as ordersGet,
  POST as ordersPost,
} from "@/app/api/t/[tenantId]/manufacturing/orders/route";
import { GET as reconciliationGet } from "@/app/api/t/[tenantId]/manufacturing/reconciliation/route";
import { POST as reportConfirmPost } from "@/app/api/t/[tenantId]/manufacturing/reports/[id]/confirm/route";
import { POST as reportDiscardPost } from "@/app/api/t/[tenantId]/manufacturing/reports/[id]/discard/route";
import {
  GET as reportGet,
  PATCH as reportPatch,
} from "@/app/api/t/[tenantId]/manufacturing/reports/[id]/route";
import { POST as reportVoidPost } from "@/app/api/t/[tenantId]/manufacturing/reports/[id]/void/route";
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
import { MANUFACTURING_PERMISSIONS } from "@/modules/manufacturing/permissions";
import { ManufacturingService } from "@/modules/manufacturing/public";
import type { OrderItem, OrderRecord } from "@/modules/manufacturing/services/orders";
import type { ReconciliationItem } from "@/modules/manufacturing/services/reconciliation";
import type { ReportRecord } from "@/modules/manufacturing/services/reports";

const origin = "https://localhost";
const PASSWORD = "nueva-clave-12";
const DAY_MS = 24 * 60 * 60 * 1000;
const TABLES = [
  "manufacturing_orders",
  "manufacturing_order_lines",
  "manufacturing_reports",
  "manufacturing_report_lines",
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
        "x-real-ip": "10.10.10.92",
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

describe("fabricaciones", () => {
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
  let warehouse2 = "";
  let product = "";
  let input1 = "";
  let input2 = "";
  let extraInput = "";
  let counter = 0;
  const reasons = new Map<string, string>();
  const units = new Map<string, string>();

  /** Operación idempotente: confirmar, descartar o anular. */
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

  async function createUser(roleCode: string, userLogin = roleCode.replace("_", "")): Promise<Session> {
    const roles = await sqlMigrator<{ id: string }[]>`
      select id from roles where tenant_id = ${admin.tenantId}::uuid and code = ${roleCode}
    `;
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

  async function unitsOf(session: Session): Promise<Map<string, string>> {
    const listed = await call<{ items: Array<{ id: string; code: string }> }>(unitsGet, session);
    return new Map(listed.body.items.map((unit) => [unit.code, unit.id]));
  }

  async function createItem(
    itemType: "producto" | "servicio" = "producto",
    options: { confirm?: boolean; lotTracked?: boolean; session?: Session } = {},
  ): Promise<string> {
    counter += 1;
    const session = options.session ?? admin;
    const classifications = await call<{ items: Array<{ id: string; code: string }> }>(
      classificationsGet,
      session === admin ? admin : session,
    );
    const created = await call<{ id: string }>(catalogPost, session, {
      body: {
        sku: `MF-${counter}`,
        name: `Artículo ${counter}`,
        itemType,
        unitId: (session === admin ? units : await unitsOf(session)).get("PZA"),
        lotTracked: options.lotTracked ?? false,
        classificationId: classifications.body.items.find((item) => item.code === "GEN")?.id,
      },
    });
    expect(created.status).toBe(200);
    if (options.confirm ?? true) {
      expect((await act(itemConfirmPost, created.body.id, {}, session)).status).toBe(200);
    }
    return created.body.id;
  }

  async function createWarehouse(code: string): Promise<string> {
    const created = await call<{ id: string }>(warehousesPost, admin, {
      body: { code, name: `Almacén ${code}` },
    });
    const assigned = await call(warehouseUsersPut, admin, {
      method: "PUT",
      id: created.body.id,
      body: { userIds: [almacen.userId] },
    });
    expect(assigned.status).toBe(200);
    return created.body.id;
  }

  const line = (productId: string, quantity: string) => ({ productId, quantity });

  function orderBody(extra: Json = {}): Json {
    return {
      productId: product,
      requestedQuantity: "10",
      lines: [line(input1, "20"), line(input2, "5")],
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

  function patchOrder(id: string, extra: Json = {}, session = captura, branchId?: string) {
    return call<OrderRecord>(orderPatch, session, {
      method: "PATCH",
      id,
      branchId,
      body: orderBody(extra),
    });
  }

  function reportBody(extra: Json = {}): Json {
    return { reportType: "parcial", producedQuantity: "2", lines: [], ...extra };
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

  async function readReport(id: string): Promise<ReportRecord> {
    const result = await call<ReportRecord>(reportGet, admin, { id });
    expect(result.status).toBe(200);
    return result.body;
  }

  function patchReport(id: string, extra: Json = {}) {
    return call<ReportRecord>(reportPatch, captura, { method: "PATCH", id, body: reportBody(extra) });
  }

  async function finishedOrder(): Promise<{ order: OrderRecord; report: ReportRecord }> {
    const order = await createOrder();
    return { order, report: await createReport(order.id, { reportType: "final" }) };
  }

  async function movement(
    type: string,
    folio: string | null,
    lines: Array<{ productId: string; quantity: string; lotCode?: string }>,
    extra: Json = {},
  ): Promise<MovementRecord> {
    const costs = type === "entrada" || extra.adjustmentDirection === "aumento";
    const created = await call<MovementRecord>(movementsPost, almacen, {
      body: {
        movementType: type,
        reasonId: reasons.get("0003"),
        warehouseId: warehouse,
        originType: "manufacturing",
        originFolio: folio,
        lines: lines.map((item) => ({ ...item, ...(costs ? { unitCost: "7.25" } : {}) })),
        ...extra,
      },
    });
    expect(created.status).toBe(200);
    const confirmed = await act<MovementRecord>(movementConfirmPost, created.body.id, {}, almacen);
    expect(confirmed.status).toBe(200);
    return confirmed.body;
  }

  const exit = (folio: string | null, quantity: string, productId = input1) =>
    movement("salida", folio, [line(productId, quantity)]);
  const entry = (folio: string | null, quantity: string, productId = product) =>
    movement("entrada", folio, [line(productId, quantity)]);
  const stockUp = (lines: Parameters<typeof movement>[2], warehouseId = warehouse) =>
    movement("entrada", null, lines, { originType: "interno", warehouseId });

  async function voidMovement(id: string): Promise<void> {
    expect((await act(movementVoidPost, id, { reason: "Corrección" }, almacen)).status).toBe(200);
  }

  async function stockSnapshot(): Promise<string> {
    const rows = await sqlMigrator`
      select product_id, warehouse_id, lot_id, quantity,
             (select count(*) from inventory_movements m where m.tenant_id = b.tenant_id) as movements
      from inventory_balances b where tenant_id = ${admin.tenantId}::uuid
      order by product_id, warehouse_id, lot_id
    `;
    return JSON.stringify(rows);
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

  /** Las órdenes salen de la más reciente a la más antigua: basta la primera página. */
  async function reconciled(orderId: string): Promise<ReconciliationItem | undefined> {
    const page = await call<Page<ReconciliationItem>>(reconciliationGet, admin, {
      query: `from=${dateOf(-1)}&to=${dateOf(1)}&limit=5`,
    });
    expect(page.status).toBe(200);
    return page.body.items.find((item) => item.orderId === orderId);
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

  type ListInput = { confirmedFrom: string; confirmedTo: string; limit: number; cursor?: string };

  function listConfirmed(session: Session, input: Partial<ListInput> = {}) {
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
        let cursor = input.cursor;
        do {
          const page = await ManufacturingService.listConfirmedOrders(tx, context, {
            confirmedFrom: dateOf(-1),
            confirmedTo: dateOf(1),
            limit: 10,
            ...input,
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
    admin = await createAdmin("MFA");
    adminB = await createAdmin("MFB");
    const initial = await sqlMigrator<{ status: string }[]>`
      select status from tenant_modules
      where tenant_id = ${admin.tenantId}::uuid and module_key = 'manufacturing'
    `;
    expect(initial[0]?.status).toBe("inactivo");
    expect((await call(ordersGet, admin)).status).toBe(403);
    for (const session of [admin, adminB]) {
      for (const moduleKey of ["catalog", "inventory", "manufacturing"]) {
        expect(await setModule(session, moduleKey, "activo")).toBe(200);
      }
      for (const [documentType, prefix] of [
        ["manufacturing_order", "OF"],
        ["manufacturing_report", "RP"],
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
    for (const [code, id] of await unitsOf(admin)) {
      units.set(code, id);
    }
    warehouse = await createWarehouse("CEN");
    warehouse2 = await createWarehouse("SUR");
    product = await createItem();
    input1 = await createItem();
    input2 = await createItem();
    extraInput = await createItem();
    // Existencia inicial, sin relación con ninguna orden.
    await stockUp([product, input1, input2, extraInput].map((id) => line(id, "1000")));
  }, 90_000);

  afterAll(async () => {
    await sqlApp.end({ timeout: 5 });
    await sqlMigrator.end({ timeout: 5 });
    await sqlSuper.end({ timeout: 5 });
    await closeDb();
    await closeValkey();
  });

  it("FORCE RLS en las cuatro tablas y sin privilegios de borrado para erp_app", async () => {
    const role = await sqlApp`select rolsuper, rolbypassrls from pg_roles where rolname = current_user`;
    expect(role[0]).toEqual({ rolsuper: false, rolbypassrls: false });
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

  it("los 11 permisos quedan asignados por rol semilla según SPEC §3.3, también al migrar", async () => {
    const assigned = async () => {
      const rows = await sqlMigrator<{ code: string; permissions: string[] | null }[]>`
        select r.code,
               array_agg(rp.permission_code order by rp.permission_code)
                 filter (where rp.permission_code like 'manufacturing.%') as permissions
        from roles r left join role_permissions rp on rp.role_id = r.id
        where r.tenant_id = ${admin.tenantId}::uuid and r.is_seed
        group by r.code order by r.code
      `;
      return [...rows];
    };
    const rows = await assigned();
    const of = (code: string) => rows.find((row) => row.code === code)?.permissions ?? null;
    expect(MANUFACTURING_PERMISSIONS).toHaveLength(11);
    expect(of("company_admin")).toEqual([...MANUFACTURING_PERMISSIONS].sort());
    expect(of("captura")).toEqual([
      "manufacturing.orders.draft",
      "manufacturing.orders.read",
      "manufacturing.reports.draft",
      "manufacturing.reports.read",
    ]);
    expect(of("almacen")).toBeNull();
    expect(of("tecnico_campo")).toBeNull();
    expect(of("solo_lectura")).toEqual([
      "manufacturing.orders.read",
      "manufacturing.reconciliation.read",
      "manufacturing.reports.read",
    ]);
    // La migración da los mismos permisos a una empresa que ya existía y se puede repetir.
    await sqlMigrator`
      delete from role_permissions
      where tenant_id = ${admin.tenantId}::uuid and permission_code like 'manufacturing.%'
    `;
    await sqlMigrator.unsafe(
      readFileSync(
        path.join(process.cwd(), "src/modules/manufacturing/sql/0011_manufacturing.sql"),
        "utf8",
      ),
    );
    expect(await assigned()).toEqual(rows);
  });

  it("la navegación muestra Fabricaciones solo con el módulo activo y permiso de órdenes o conciliación", () => {
    const shows = (permission: string, status: string) =>
      visibleNav(["core.session.use", permission], [{ moduleKey: "manufacturing", status }]).some(
        (item) => item.label === "Fabricaciones",
      );
    for (const permission of ["manufacturing.orders.read", "manufacturing.reconciliation.read"]) {
      expect(shows(permission, "activo")).toBe(true);
      expect(shows(permission, "inactivo")).toBe(false);
    }
    expect(shows("manufacturing.reports.read", "activo")).toBe(false);
    expect(shows("manufacturing.orders.draft", "activo")).toBe(false);
  });

  it("flujo principal: orden, salida de insumos, parcial, final, entrada y conciliación", async () => {
    const initialStock = await stockSnapshot();
    const created = await call<OrderRecord>(ordersPost, captura, {
      body: orderBody({ notes: "Pedido interno" }),
    });
    expect(created.status).toBe(200);
    expect(created.body).toMatchObject({
      status: "borrador",
      folio: null,
      confirmedAt: null,
      progress: null,
      sku: "MF-1",
      requestedQuantity: "10",
      notes: "Pedido interno",
      authorName: "Cuenta captura",
    });
    expect(created.body.lines).toHaveLength(2);
    const id = created.body.id;
    expect((await act(orderConfirmPost, id, {}, captura)).status).toBe(403);
    const confirmed = await act<OrderRecord>(orderConfirmPost, id);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body).toMatchObject({
      status: "confirmado",
      progress: "sin_reporte",
      producedQuantity: "0",
      productionDifference: "-10",
    });
    const folio = confirmed.body.folio;
    expect(folio).toMatch(/^OF-[0-9]{6}$/);
    expect(Math.abs(Date.now() - Date.parse(confirmed.body.confirmedAt ?? ""))).toBeLessThan(60_000);
    expect(await stockSnapshot()).toBe(initialStock);

    const out = await movement("salida", folio, [line(input1, "22"), line(input2, "5.5")]);
    const stock = await stockSnapshot();

    const draft = await draftReport(id, {
      producedQuantity: "6",
      lines: [line(input1, "12"), line(input2, "3.00")],
    });
    expect(draft.status).toBe(200);
    expect(draft.body).toMatchObject({ status: "borrador", folio: null, confirmBlocker: null });
    expect((await act(reportConfirmPost, draft.body.id, {}, captura)).status).toBe(403);
    const first = await act<ReportRecord>(reportConfirmPost, draft.body.id);
    expect(first.body.folio).toMatch(/^RP-[0-9]{6}$/);
    expect(first.body.lines[1]).toMatchObject({ sku: "MF-3", unitCode: "PZA", quantity: "3.00" });
    expect(await readOrder(id)).toMatchObject({
      progress: "en_proceso",
      producedQuantity: "6",
      productionDifference: "-4",
    });
    expect(await reconciled(id)).toMatchObject({ result: "con_diferencia", progress: "en_proceso" });

    const second = await createReport(id, {
      reportType: "final",
      producedQuantity: "5",
      lines: [line(input1, "10"), line(input2, "2.5")],
    });
    expect(second.folio).not.toBe(first.body.folio);
    expect(await readOrder(id)).toMatchObject({
      status: "confirmado",
      progress: "terminada",
      producedQuantity: "11",
      productionDifference: "1",
      inputs: [
        { productId: input1, plannedQuantity: "20", usedQuantity: "22", consumptionDifference: "2" },
        { productId: input2, plannedQuantity: "5", usedQuantity: "5.50", consumptionDifference: "0.50" },
      ],
    });
    const listed = await call<Page<OrderItem>>(ordersGet, lectura, { query: "limit=1" });
    expect(listed.body.items[0]).toMatchObject({ id, producedQuantity: "11", progress: "terminada" });
    const reports = await call<Page<ReportRecord>>(orderReportsGet, lectura, { id });
    expect(reports.body.items.map((item) => item.folio)).toEqual([second.folio, first.body.folio]);
    expect(await stockSnapshot()).toBe(stock);
    expect((await reconciled(id))?.result).toBe("con_diferencia");

    const inbound = await entry(folio, "11");
    expect(await reconciled(id)).toMatchObject({
      result: "conciliada",
      progress: "terminada",
      finishedProduct: { productId: product, produced: "11", net: "11", difference: "0" },
      inputs: [
        { productId: input1, used: "22", net: "22", difference: "0" },
        { productId: input2, used: "5.50", net: "5.5", difference: "0.00" },
      ],
      movementFolios: [out.folio, inbound.folio],
    });
  });

  it("descartar y anular dejan bitácora, no borran la fila y no guardan las notas", async () => {
    const secret = "Nota reservada de planta";
    const order = await createOrder({ notes: secret });
    const report = await createReport(order.id, { notes: secret });
    const draft = await draftOrder({ notes: secret });
    expect((await patchOrder(draft.id, { notes: secret })).status).toBe(200);
    const pending = (await draftReport(order.id, { notes: secret })).body;
    expect((await patchReport(pending.id, { notes: secret })).status).toBe(200);
    expect((await act(orderDiscardPost, draft.id)).body).toMatchObject({ status: "descartado", folio: null });
    expect((await act(orderConfirmPost, draft.id)).status).toBe(409);
    expect((await patchOrder(draft.id)).status).toBe(409);
    expect((await act(reportDiscardPost, pending.id)).status).toBe(200);
    expect((await patchReport(pending.id)).status).toBe(409);
    expect((await act(reportVoidPost, report.id, { reason: "" })).status).toBe(400);
    expect((await act(reportVoidPost, report.id, { reason: "Error de captura" })).status).toBe(200);
    expect((await act(orderVoidPost, order.id, { reason: " " })).status).toBe(400);
    const voided = await act<OrderRecord>(orderVoidPost, order.id, { reason: "Cancelada" });
    expect(voided.body).toMatchObject({ status: "anulado", folio: order.folio, progress: null });
    expect((await act(orderVoidPost, order.id, { reason: "Otra vez" })).status).toBe(409);

    const actions = async (id: string) => (await auditOf(id)).map((row) => row.action);
    expect(await actions(draft.id)).toEqual([
      "manufacturing_order.created",
      "manufacturing_order.updated",
      "manufacturing_order.discarded",
    ]);
    expect(await actions(pending.id)).toEqual([
      "manufacturing_report.created",
      "manufacturing_report.updated",
      "manufacturing_report.discarded",
    ]);
    expect((await auditOf(order.id)).at(-1)).toMatchObject({
      action: "manufacturing_order.voided",
      reason: "Cancelada",
    });
    expect(await auditOf(report.id)).toMatchObject([
      { action: "manufacturing_report.created" },
      { action: "manufacturing_report.confirmed", metadata: { reportType: "parcial", folio: report.folio } },
      { action: "manufacturing_report.voided", reason: "Error de captura" },
    ]);
    for (const id of [order.id, report.id, draft.id, pending.id]) {
      expect(JSON.stringify(await auditOf(id))).not.toContain(secret);
    }
    const rows = await sqlMigrator<{ status: string }[]>`
      select status from manufacturing_orders where id in (${draft.id}::uuid, ${order.id}::uuid)
      union all
      select status from manufacturing_reports where id in (${report.id}::uuid, ${pending.id}::uuid)
    `;
    expect(rows.map((row) => row.status).sort()).toEqual(["anulado", "anulado", "descartado", "descartado"]);
  });

  it("orden: mínimos, solo productos, insumos y sucursal", async () => {
    const status = async (extra: Json) =>
      (await call(ordersPost, captura, { body: orderBody(extra) })).status;
    expect(await status({ productId: undefined })).toBe(400);
    expect(await status({ requestedQuantity: undefined })).toBe(400);
    expect(await status({ requestedQuantity: "0" })).toBe(400);
    expect(await status({ requestedQuantity: "-2" })).toBe(400);

    const service = await createItem("servicio");
    expect(await status({ productId: service })).toBe(400);
    const blockedClass = await call<{ id: string }>(classificationsPost, admin, {
      body: { code: "INS", name: "Insumo", manufacturable: false },
    });
    expect(blockedClass.status).toBe(200);
    const blockedUnits = await call<{ items: Array<{ id: string; code: string }> }>(unitsGet, admin);
    const blockedItem = await call<{ id: string }>(catalogPost, admin, {
      body: {
        sku: "MF-NOFAB",
        name: "No fabricable",
        itemType: "producto",
        unitId: blockedUnits.body.items.find((unit) => unit.code === "PZA")?.id,
        lotTracked: false,
        classificationId: blockedClass.body.id,
      },
    });
    expect(blockedItem.status).toBe(200);
    expect((await act(itemConfirmPost, blockedItem.body.id)).status).toBe(200);
    expect(await status({ productId: blockedItem.body.id })).toBe(400);
    expect(await status({ lines: [line(service, "1")] })).toBe(400);
    expect(await status({ lines: [line(input1, "1"), line(input1.toUpperCase(), "2")] })).toBe(400);
    expect(await status({ lines: [line(product, "1")] })).toBe(400);
    for (const missing of [
      uuidv7(),
      await createItem("producto", { confirm: false }),
      await createItem("producto", { session: adminB }),
    ]) {
      expect(await status({ productId: missing })).toBe(404);
      expect(await status({ lines: [line(missing, "1")] })).toBe(404);
    }

    // Sin insumos se guarda, pero no se confirma.
    const empty = await draftOrder({ lines: [] });
    expect((await act(orderConfirmPost, empty.id)).status).toBe(400);
    // Un borrador no pertenece a quien lo creó; guardar otra vez el mismo insumo no choca.
    expect((await patchOrder(empty.id, { requestedQuantity: "3" }, admin)).body.requestedQuantity).toBe("3");
    expect((await patchOrder(empty.id)).body.lines).toHaveLength(2);
    // Cambiar el producto por uno de sus insumos se rechaza.
    expect((await patchOrder(empty.id, { productId: input1 })).status).toBe(400);

    const body = orderBody();
    expect((await call(ordersPost, captura, { body, branchId: null })).status).toBe(400);
    expect((await call(ordersPost, captura, { body, branchId: north })).status).toBe(403);
    expect((await patchOrder(empty.id, {}, admin, north)).status).toBe(409);
    expect((await act(orderConfirmPost, empty.id, {}, admin, north)).status).toBe(409);
    expect((await act(orderConfirmPost, empty.id)).status).toBe(200);

    // El producto de una orden sí puede ser insumo de otra.
    const parent = await createOrder({ productId: extraInput, lines: [line(product, "4")] });
    expect(parent.lines[0]?.productId).toBe(product);
  });

  it("los productos se comprueban otra vez al confirmar y con Catálogo inactivo se rechazan", async () => {
    const leaving = await createItem();
    const draft = await draftOrder({ productId: leaving });
    const withLeavingInput = await draftOrder({ lines: [line(leaving, "1")] });
    const order = await createOrder();
    const report = (await draftReport(order.id, { lines: [line(leaving, "1")] })).body;
    expect((await act(itemVoidPost, leaving, { reason: "Obsoleto" })).status).toBe(200);
    expect((await act(orderConfirmPost, draft.id)).status).toBe(404);
    expect((await act(orderConfirmPost, withLeavingInput.id)).status).toBe(404);
    expect(await readOrder(draft.id)).toMatchObject({ status: "borrador", folio: null, sku: null });
    expect((await act(reportConfirmPost, report.id)).status).toBe(404);
    expect((await readReport(report.id)).status).toBe("borrador");

    const other = await draftOrder();
    try {
      expect(await setModule(admin, "catalog", "inactivo")).toBe(200);
      expect((await call(ordersPost, captura, { body: orderBody() })).status).toBe(403);
      expect((await act(orderConfirmPost, other.id)).status).toBe(403);
      expect((await draftReport(order.id, { lines: [line(input1, "1")] })).status).toBe(403);
      expect((await readOrder(order.id)).sku).toBe("MF-1");
    } finally {
      expect(await setModule(admin, "catalog", "activo")).toBe(200);
    }
  });

  it("reporte: solo sobre una orden confirmada y sin terminar", async () => {
    const draft = await draftOrder();
    expect((await draftReport(draft.id)).status).toBe(409);
    expect((await act(orderDiscardPost, draft.id)).status).toBe(200);
    expect((await draftReport(draft.id)).status).toBe(409);

    // El borrador de una orden que después se anula solo se puede descartar.
    const voided = await createOrder();
    const orphan = (await draftReport(voided.id)).body;
    expect((await act(orderVoidPost, voided.id, { reason: "Baja" })).status).toBe(200);
    expect((await draftReport(voided.id)).status).toBe(409);
    expect((await patchReport(orphan.id)).status).toBe(409);
    expect((await act(reportConfirmPost, orphan.id)).status).toBe(409);
    expect((await act(reportDiscardPost, orphan.id)).body.status).toBe("descartado");

    const { order } = await finishedOrder();
    expect((await draftReport(order.id)).status).toBe(409);
  });

  it("reporte: datos para confirmar, cantidad cero, insumos y campos no previstos", async () => {
    const order = await createOrder();
    const status = async (extra: Json) => (await draftReport(order.id, extra)).status;
    expect(await status({ reportType: "otro" })).toBe(400);
    expect(await status({ orderId: order.id })).toBe(400);
    expect(await status({ lines: [line(await createItem("servicio"), "1")] })).toBe(400);
    expect(await status({ lines: [line(input1, "1"), line(input1, "1")] })).toBe(400);
    expect(await status({ lines: [line(product, "1")] })).toBe(400);
    for (const extra of [
      { confirmedAt: "2020-01-01" },
      { date: "2020-01-01" },
      { unitCost: "10" },
      { scrapQuantity: "1" },
      { defectiveQuantity: "1" },
      { warehouseId: warehouse },
    ]) {
      expect(await status(extra)).toBe(400);
      expect((await call(ordersPost, captura, { body: orderBody(extra) })).status).toBe(400);
      expect((await act(orderVoidPost, order.id, { reason: "x", ...extra })).status).toBe(400);
    }
    expect(await status({ lines: [{ ...line(input1, "1"), waste: "1" }] })).toBe(400);

    const draft = await draftReport(order.id, { reportType: null, producedQuantity: null });
    expect(draft.status).toBe(200);
    const id = draft.body.id;
    expect((await act(reportConfirmPost, id, { confirmedAt: "2020-01-01" })).status).toBe(400);
    for (const invalid of [
      { reportType: null },
      { producedQuantity: null },
      { producedQuantity: "0" },
      { producedQuantity: "0.00" },
    ]) {
      const patched = await patchReport(id, invalid);
      expect(patched.status).toBe(200);
      expect(patched.body.confirmBlocker).not.toBeNull();
      expect((await act(reportConfirmPost, id)).status).toBe(400);
      expect(await readReport(id)).toMatchObject({ status: "borrador", folio: null });
    }
    // Parcial con cero y un insumo que no estaba previsto.
    expect((await patchReport(id, { producedQuantity: "0", lines: [line(extraInput, "1.5")] })).status).toBe(200);
    expect((await act(reportConfirmPost, id)).status).toBe(200);
    const current = await readOrder(order.id);
    expect(current).toMatchObject({ progress: "en_proceso", producedQuantity: "0" });
    expect(current.inputs[2]).toMatchObject({
      productId: extraInput,
      plannedQuantity: "0",
      usedQuantity: "1.5",
      consumptionDifference: "1.5",
    });
    expect((await reconciled(order.id))?.progress).toBe("en_proceso");

    // Alcanzar lo pedido no termina la orden.
    await createReport(order.id, { producedQuantity: "10" });
    expect(await readOrder(order.id)).toMatchObject({ progress: "en_proceso", productionDifference: "0" });

    // Final con cero y sin insumos, por debajo de lo pedido.
    const under = await createOrder();
    await createReport(under.id, { reportType: "final", producedQuantity: "0" });
    expect(await readOrder(under.id)).toMatchObject({
      status: "confirmado",
      progress: "terminada",
      productionDifference: "-10",
    });
  });

  it("terminar exige no tener otro borrador, y para corregir se anula primero el final", async () => {
    const order = await createOrder();
    const partial = await createReport(order.id);
    const pending = (await draftReport(order.id)).body;
    const last = (await draftReport(order.id, { reportType: "final" })).body;
    expect(last.confirmBlocker).toContain("borrador");
    const blocked = await act(reportConfirmPost, last.id);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error?.message).toContain("borrador");
    expect((await act(reportDiscardPost, pending.id)).status).toBe(200);
    expect((await act(reportConfirmPost, last.id)).status).toBe(200);

    expect((await act(reportVoidPost, partial.id, { reason: "Error" })).status).toBe(409);
    const before = await stockSnapshot();
    expect((await act(reportVoidPost, last.id, { reason: "Faltó producción" })).status).toBe(200);
    expect(await readOrder(order.id)).toMatchObject({ progress: "en_proceso", producedQuantity: "2" });
    await createReport(order.id, { reportType: "final" });
    expect((await readOrder(order.id)).progress).toBe("terminada");
    expect(await stockSnapshot()).toBe(before);
  });

  it("cantidades de 000A §5.1 y diferencias entre −1 y 0", async () => {
    const order = await createOrder({ requestedQuantity: "2.5", lines: [line(input1, "1.5")] });
    for (const quantity of ["-1", "-0.5", "1.1234567", "1e3", "01", "", "1,000", "1000000000000"]) {
      const checks = [
        (await call(ordersPost, captura, { body: orderBody({ requestedQuantity: quantity }) })).status,
        (await draftReport(order.id, { producedQuantity: quantity })).status,
        (await draftReport(order.id, { lines: [line(input1, quantity)] })).status,
      ];
      expect([quantity, ...checks]).toEqual([quantity, 400, 400, 400]);
    }
    expect((await draftReport(order.id, { lines: [line(input1, "0")] })).status).toBe(400);
    expect((await draftReport(order.id, { producedQuantity: 1 })).status).toBe(400);
    expect((await draftReport(order.id, { lines: [{ productId: input1, quantity: 1 }] })).status).toBe(400);

    await createReport(order.id, { producedQuantity: "2", lines: [line(input1, "1")] });
    expect(await readOrder(order.id)).toMatchObject({
      productionDifference: "-0.5",
      inputs: [{ consumptionDifference: "-0.5" }],
    });
    await entry(order.folio, "2.5");
    await exit(order.folio, "1.5");
    expect(await reconciled(order.id)).toMatchObject({
      result: "con_diferencia",
      finishedProduct: { difference: "-0.5" },
      inputs: [{ difference: "-0.5" }],
    });

    // Un total que no cabe en la precisión permitida se rechaza al confirmar.
    const huge = await createOrder();
    await createReport(huge.id, { producedQuantity: "999999999999" });
    const overflow = (await draftReport(huge.id, { producedQuantity: "1" })).body;
    expect((await act(reportConfirmPost, overflow.id)).status).toBe(400);
    expect((await readOrder(huge.id)).producedQuantity).toBe("999999999999");
  });

  it("un confirmado y sus insumos no se editan, tampoco por SQL directo", async () => {
    const order = await createOrder();
    const report = await createReport(order.id, { lines: [line(input1, "1")] });
    expect((await patchOrder(order.id, {}, admin)).status).toBe(409);
    expect((await patchReport(report.id)).status).toBe(409);
    expect((await act(orderDiscardPost, order.id)).status).toBe(409);
    expect((await act(orderConfirmPost, order.id)).status).toBe(409);
    expect((await act(reportDiscardPost, report.id)).status).toBe(409);
    expect((await act(reportConfirmPost, report.id)).status).toBe(409);

    const fails = (run: Parameters<typeof asApp>[1]) => expect(asApp(admin, run)).rejects;
    await fails(
      (tx) => tx`update manufacturing_orders set notes = 'x' where id = ${order.id}::uuid`,
    ).toThrow(/invalid manufacturing document transition/);
    await fails(
      (tx) => tx`update manufacturing_orders set status = 'anulado' where id = ${order.id}::uuid`,
    ).toThrow(/void requires a reason/);
    await fails(async (tx) => {
      await tx`select set_config('app.void_reason', 'x', true)`;
      await tx`update manufacturing_orders set status = 'anulado', folio = 'X-1' where id = ${order.id}::uuid`;
    }).toThrow(/void cannot rewrite/);
    await fails(
      (tx) => tx`update manufacturing_reports set produced_quantity = 9 where id = ${report.id}::uuid`,
    ).toThrow(/invalid manufacturing document transition/);
    await fails(
      (tx) => tx`update manufacturing_order_lines set quantity = 9 where order_id = ${order.id}::uuid`,
    ).toThrow(/manufacturing lines locked/);
    await fails(
      (tx) => tx`update manufacturing_report_lines set removed_at = now() where report_id = ${report.id}::uuid`,
    ).toThrow(/manufacturing lines locked/);
    await fails(
      (tx) => tx`
        insert into manufacturing_report_lines (id, tenant_id, report_id, product_id, quantity,
          quantity_scale, created_by, created_at, updated_by, updated_at)
        values (uuidv7(), ${admin.tenantId}::uuid, ${report.id}::uuid, ${input2}::uuid, 1, 0,
          ${admin.userId}::uuid, now(), ${admin.userId}::uuid, now())
      `,
    ).toThrow(/manufacturing lines locked/);
  });

  it("anular una orden con Almacén activo: exige anular antes reportes y movimientos vigentes", async () => {
    const { order, report } = await finishedOrder();
    const out = await exit(order.folio, "1");
    const voidIt = () => act(orderVoidPost, order.id, { reason: "Cancelada" });
    const both = await voidIt();
    expect(both.status).toBe(409);
    expect(both.body.error?.message).toContain(report.folio);
    expect(both.body.error?.message).toContain(out.folio);
    expect((await act(reportVoidPost, report.id, { reason: "Error" })).status).toBe(200);
    const onlyMovement = await voidIt();
    expect(onlyMovement.status).toBe(409);
    expect(onlyMovement.body.error?.message).toContain(out.folio);
    await voidMovement(out.id);
    // El contra-movimiento queda confirmado, pero no es vigente.
    expect((await voidIt()).status).toBe(200);
  });

  it("con Almacén inactivo: anular no consulta movimientos y la conciliación se rechaza", async () => {
    const order = await createOrder();
    await exit(order.folio, "1");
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
      body: { branchId: north, documentType: "manufacturing_order", prefix: "OF", padLength: 6 },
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
      body: { prefix: "OFN", padLength: 6, status: "activa" },
    });
    expect(changed.status).toBe(200);
    const confirmed = await act<OrderRecord>(orderConfirmPost, order.id, {}, admin, north);
    expect(confirmed.body.folio).toBe("OFN-000001");

    // Norte no tiene serie de reportes: el reporte sigue en borrador.
    const report = await call<ReportRecord>(reportsPost, admin, {
      id: order.id,
      branchId: north,
      body: reportBody(),
    });
    expect(report.body.branchId).toBe(north);
    expect((await act(reportConfirmPost, report.body.id, {}, admin, north)).status).toBe(409);
    expect((await readReport(report.body.id)).status).toBe("borrador");
  });

  it("conciliación: diferencias en un solo bloque, anulados, otros módulos y sin costos", async () => {
    const order = await createOrder();
    const folio = order.folio;
    const spy = vi.spyOn(InventoryService, "listMovementsByOrigin");
    try {
      // Los insumos solo previstos no aparecen.
      expect(await reconciled(order.id)).toMatchObject({
        result: "conciliada",
        progress: "sin_reporte",
        finishedProduct: { produced: "0", net: "0", difference: "0" },
        inputs: [],
      });
      expect(spy).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
        originType: "manufacturing",
        originFolio: folio,
      });
    } finally {
      spy.mockRestore();
    }

    const report = await createReport(order.id, { producedQuantity: "4", lines: [line(input1, "3")] });
    await entry(folio, "4");
    expect(await reconciled(order.id)).toMatchObject({
      result: "con_diferencia",
      finishedProduct: { difference: "0" },
      inputs: [{ productId: input1, used: "3", net: "0", difference: "3" }],
    });
    await exit(folio, "3");
    const matched = await reconciled(order.id);
    expect(matched?.result).toBe("conciliada");
    expect(matched?.inputs).toHaveLength(1);
    expect(JSON.stringify(matched)).not.toMatch(/cost|amount|price|7\.25/i);

    // Diferencia solo en producto terminado; al anular el movimiento deja de contar.
    const extra = await entry(folio, "1");
    expect(await reconciled(order.id)).toMatchObject({
      result: "con_diferencia",
      finishedProduct: { net: "5", difference: "-1" },
      inputs: [{ difference: "0" }],
    });
    await voidMovement(extra.id);
    const extraOut = await exit(folio, "2");
    await voidMovement(extraOut.id);
    expect((await reconciled(order.id))?.result).toBe("conciliada");
    await movement("salida", folio, [line(input1, "7")], { originType: "repair" });
    expect((await reconciled(order.id))?.result).toBe("conciliada");

    expect((await act(reportVoidPost, report.id, { reason: "Error" })).status).toBe(200);
    expect(await reconciled(order.id)).toMatchObject({
      result: "con_diferencia",
      finishedProduct: { produced: "0", net: "4" },
      inputs: [{ productId: input1, sku: "MF-2", used: "0", net: "3", difference: "-3" }],
    });

    const cancelled = await createOrder();
    expect((await act(orderVoidPost, cancelled.id, { reason: "Baja" })).status).toBe(200);
    await exit(cancelled.folio, "1");
    expect(await reconciled(cancelled.id)).toBeUndefined();
    expect(await reconciled((await draftOrder()).id)).toBeUndefined();
  });

  it("conciliación: devoluciones en los dos sentidos y netos negativos", async () => {
    const order = await createOrder();
    await createReport(order.id, { producedQuantity: "3", lines: [line(input1, "4")] });
    await entry(order.folio, "5");
    await exit(order.folio, "2", product);
    await exit(order.folio, "6");
    await entry(order.folio, "2", input1);
    expect(await reconciled(order.id)).toMatchObject({
      result: "conciliada",
      finishedProduct: { net: "3" },
      inputs: [{ net: "4" }],
    });

    const negative = await createOrder();
    await entry(negative.folio, "1");
    await exit(negative.folio, "1.5", product);
    await entry(negative.folio, "0.25", input1);
    expect(await reconciled(negative.id)).toMatchObject({
      result: "con_diferencia",
      finishedProduct: { produced: "0", net: "-0.5", difference: "0.5" },
      inputs: [{ used: "0", net: "-0.25", difference: "0.25" }],
    });
  });

  it("conciliación: suma almacenes y lotes, y muestra productos no reportados aun sin Catálogo", async () => {
    const lotted = await createItem("producto", { lotTracked: true });
    const lot = (lotCode: string, quantity: string) => ({ productId: lotted, quantity, lotCode });
    await stockUp([lot("L1", "10"), lot("L2", "10")]);
    await stockUp([line(input1, "10")], warehouse2);
    const order = await createOrder();
    await createReport(order.id, {
      producedQuantity: "2",
      lines: [line(lotted, "3"), line(input1, "5")],
    });
    await entry(order.folio, "1");
    await movement("entrada", order.folio, [line(product, "1")], { warehouseId: warehouse2 });
    await movement("salida", order.folio, [lot("L1", "1"), lot("L2", "2")]);
    await exit(order.folio, "2");
    await movement("salida", order.folio, [line(input1, "3")], { warehouseId: warehouse2 });
    expect(await reconciled(order.id)).toMatchObject({
      result: "conciliada",
      finishedProduct: { net: "2" },
      inputs: [
        { productId: lotted, net: "3" },
        { productId: input1, net: "5" },
      ],
    });

    await exit(order.folio, "1", extraInput);
    const unreported = (await reconciled(order.id))?.inputs.find((item) => item.productId === extraInput);
    expect(unreported).toMatchObject({ sku: "MF-4", productName: "Artículo 4", used: "0", net: "1" });
    try {
      expect(await setModule(admin, "catalog", "inactivo")).toBe(200);
      const result = await reconciled(order.id);
      expect(result).toMatchObject({ result: "con_diferencia", finishedProduct: { sku: "MF-1" } });
      expect(result?.inputs.find((item) => item.productId === input1)?.sku).toBe("MF-2");
      expect(result?.inputs.find((item) => item.productId === extraInput)).toMatchObject({
        sku: null,
        productName: null,
        used: "0",
      });
    } finally {
      expect(await setModule(admin, "catalog", "activo")).toBe(200);
    }
  });

  it("conciliación: un ajuste vigente no se suma y deja la orden por revisar", async () => {
    const order = await createOrder();
    await createReport(order.id, { producedQuantity: "2", lines: [line(input1, "2")] });
    await entry(order.folio, "2");
    await exit(order.folio, "2");
    const adjust = () =>
      movement("ajuste", order.folio, [line(input1, "1")], { adjustmentDirection: "disminucion" });
    const adjustment = await adjust();
    const review = await reconciled(order.id);
    expect(review).toMatchObject({
      result: "por_revisar",
      adjustmentFolios: [adjustment.folio],
      inputs: [{ used: "2", net: "2", difference: "0" }],
    });
    expect(review?.movementFolios).not.toContain(adjustment.folio);
    expect((await reconciliation("result=por_revisar")).map((item) => item.orderId)).toContain(order.id);
    await voidMovement(adjustment.id);
    expect(await reconciled(order.id)).toMatchObject({ result: "conciliada", adjustmentFolios: [] });

    await exit(order.folio, "1");
    const again = await adjust();
    expect((await reconciled(order.id))?.result).toBe("por_revisar");
    await voidMovement(again.id);
    expect((await reconciled(order.id))?.result).toBe("con_diferencia");
  });

  it("conciliación: filtros, paginación y consulta solo por servicios públicos", async () => {
    const spy = vi.spyOn(InventoryService, "listMovementsByOrigin");
    const onHand = vi.spyOn(InventoryService, "productHasOnHand");
    let all: ReconciliationItem[];
    try {
      all = await reconciliation();
      expect(spy).toHaveBeenCalledTimes(all.length);
      expect(onHand).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      onHand.mockRestore();
    }
    expect(all.length).toBeGreaterThan(3);
    for (const result of ["conciliada", "con_diferencia"]) {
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

    const root = path.join(process.cwd(), "src", "modules", "manufacturing");
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((name) =>
      /\.(ts|tsx|sql)$/.test(name),
    );
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const text = readFileSync(path.join(root, file), "utf8");
      expect(text).not.toMatch(
        /\b(from|join|update|into|references)\s+(parties|catalog_\w+|inventory_\w+|warehouses|user_warehouses|movement_reasons|service_\w+|repair_\w+)\b/i,
      );
      expect(text).not.toMatch(/modules\/(repairs|field-service|partners)|productHasOnHand|parseFloat|decimal[.]js/);

    }
  });

  it("listConfirmedOrders: solo confirmadas de sucursales asignadas, sin notas ni previstos", async () => {
    const planned = await createItem();
    const unplanned = await createItem();
    const correct = async (id: string, name: string, unit: string) =>
      expect(
        (await call(itemPatch, admin, { method: "PATCH", id, body: { name, unitId: units.get(unit) } })).status,
      ).toBe(200);
    const order = await createOrder({
      notes: "Nota de la orden",
      lines: [line(planned, "8"), line(input2, "1")],
    });
    const plannedName = order.lines[0]?.productName;
    const plannedSku = order.lines[0]?.sku;
    await correct(planned, "Nombre nuevo", "KG");
    await createReport(order.id, {
      producedQuantity: "1.5",
      notes: "Nota del reporte",
      lines: [line(planned, "1.5"), line(unplanned, "1")],
    });
    await correct(unplanned, "Reciente", "KG");
    const last = await createReport(order.id, {
      reportType: "final",
      producedQuantity: "0.25",
      lines: [line(planned, "0.25"), line(unplanned, "2")],
    });
    const untouched = await createOrder();

    // Basta el permiso del llamador: Almacén no tiene ninguno de este módulo.
    const items = await listConfirmed(almacen);
    const found = items.find((item) => item.orderId === order.id);
    expect(found).toEqual({
      orderId: order.id,
      folio: order.folio,
      branchId: admin.branchId,
      confirmedAt: order.confirmedAt,
      finished: true,
      product: {
        productId: product,
        sku: "MF-1",
        productName: "Artículo 1",
        unitCode: "PZA",
        requestedQuantity: "10",
        producedQuantity: "1.75",
      },
      usedInputs: [
        { productId: planned, sku: plannedSku, productName: plannedName, unitCode: "PZA", quantity: "1.75" },
        { productId: unplanned, sku: last.lines[1]?.sku, productName: "Reciente", unitCode: "KG", quantity: "3" },
      ],
    });
    expect(items.find((item) => item.orderId === untouched.id)).toMatchObject({
      finished: false,
      product: { producedQuantity: "0" },
      usedInputs: [],
    });
    expect(items.every((item) => item.branchId === admin.branchId)).toBe(true);
    expect((await listConfirmed(admin)).some((item) => item.branchId === north)).toBe(true);
    const states = await sqlMigrator<{ status: string }[]>`
      select distinct status from manufacturing_orders where id in ${sqlMigrator(items.map((item) => item.orderId))}
    `;
    expect(states).toEqual([{ status: "confirmado" }]);
    expect(await listConfirmed(adminB)).toEqual([]);
    expect(await listConfirmed(admin, { confirmedFrom: "2020-01-01", confirmedTo: "2020-01-31" })).toEqual([]);
    const sameDay = new Date(order.confirmedAt ?? "").toLocaleDateString("en-CA", {
      timeZone: "America/Mexico_City",
    });
    const exact = await listConfirmed(admin, { confirmedFrom: sameDay, confirmedTo: sameDay, limit: 100 });
    expect(exact.some((item) => item.orderId === order.id)).toBe(true);
    for (const invalid of [
      { confirmedFrom: dateOf(1), confirmedTo: dateOf() },
      { confirmedFrom: "hoy" },
      { limit: 0 },
      { limit: 101 },
      { cursor: "abc" },
    ]) {
      await expect(listConfirmed(admin, invalid)).rejects.toMatchObject({ status: 400 });
    }
    expect(await setModule(adminB, "manufacturing", "inactivo")).toBe(200);
    await expect(listConfirmed(adminB)).rejects.toMatchObject({ status: 403 });
    expect((await call(ordersGet, adminB)).status).toBe(403);
    expect(await setModule(adminB, "manufacturing", "activo")).toBe(200);
  });

  it("folios de origen: Almacén lista los de Fabricaciones sin permiso de ese módulo", async () => {
    const order = await createOrder();
    const listed = await call<{ items: Array<{ id: string; folio: string }> }>(originFoliosGet, almacen, {
      query: "originType=manufacturing&limit=100",
    });
    expect(listed.status).toBe(200);
    expect(listed.body.items.some((item) => item.folio === order.folio)).toBe(true);
    expect((await call(ordersGet, almacen)).status).toBe(403);
    expect((await call(originFoliosGet, tecnico, { query: "originType=manufacturing" })).status).toBe(403);
  });

  it("aislamiento: sin permiso, otra empresa, pestaña ajena y sucursal no asignada", async () => {
    const order = await createOrder();
    await createReport(order.id, { lines: [line(input1, "1")] });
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
      ["reconciliation.read", reconciliationGet, { query: range }],
    ];
    expect(new Set(actions.map(([name]) => `manufacturing.${name}`))).toEqual(
      new Set(MANUFACTURING_PERMISSIONS),
    );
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
      if (options.id || "productId" in ((options.body ?? {}) as Json)) {
        expect([name, (await call(handler, adminB, options)).status]).toEqual([name, 404]);
      }
      if (options.body !== undefined) {
        expect([name, (await call(handler, admin, { ...options, branchId: null })).status]).toEqual([name, 400]);
      }
    }
    expect((await call<Page<OrderItem>>(ordersGet, adminB)).body.items).toEqual([]);
    expect(await reconciliation("", adminB)).toEqual([]);
    expect((await call<ReportRecord>(reportGet, lectura, { id: report.id })).body.status).toBe("borrador");

    // Sucursal no asignada: ni se ve el documento ni se opera con esa cabecera.
    const inNorth = await draftOrder({}, north);
    expect((await call(orderGet, lectura, { id: inNorth.id })).status).toBe(404);
    expect((await call(orderReportsGet, lectura, { id: inNorth.id })).status).toBe(404);
    expect((await patchOrder(inNorth.id)).status).toBe(404);
    expect((await patchOrder(inNorth.id, {}, captura, north)).status).toBe(403);
    const northReports = await sqlMigrator<{ id: string }[]>`
      select id from manufacturing_reports where branch_id = ${north}::uuid
    `;
    const hidden = northReports[0]?.id ?? "";
    expect((await call(reportGet, lectura, { id: hidden })).status).toBe(404);
    expect((await patchReport(hidden)).status).toBe(404);
    const visible = await call<Page<OrderItem>>(ordersGet, captura, { query: "limit=100" });
    expect(visible.body.items.length).toBeGreaterThan(0);
    expect(visible.body.items.every((item) => item.branchId === admin.branchId)).toBe(true);
    expect((await reconciliation("", lectura)).every((item) => item.branchId === admin.branchId)).toBe(true);

    await asApp(adminB, async (tx) => {
      for (const table of TABLES) {
        expect(await tx`select 1 from ${tx(table)}`).toHaveLength(0);
      }
    });
    for (const table of TABLES) {
      expect(await sqlMigrator`select 1 from ${sqlMigrator(table)} where tenant_id = ${admin.tenantId}::uuid limit 1`).toHaveLength(1);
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
    const report = (await draftReport(order.id, { reportType: "final" })).body;
    await twice(reportDiscardPost, (await draftReport(order.id)).body.id);
    await twice(reportConfirmPost, report.id);
    await twice(reportVoidPost, report.id, { reason: "Error" });
    await twice(orderVoidPost, order.id, { reason: "Baja" });
    expect((await auditOf(order.id)).map((row) => row.action)).toEqual([
      "manufacturing_order.created",
      "manufacturing_order.confirmed",
      "manufacturing_order.voided",
    ]);
    expect(await auditOf(report.id)).toHaveLength(3);

    const other = await createOrder();
    const key = { clientOperationId: uuidv7(), reason: "Baja" };
    expect((await act(orderVoidPost, other.id, key)).status).toBe(200);
    const different = await act(orderVoidPost, other.id, { ...key, reason: "Otro motivo" });
    expect([different.status, different.body.error?.code]).toEqual([409, "idempotency_conflict"]);
    expect(different.body.folio).toBeUndefined();

    // Otro usuario con el mismo permiso y el mismo contenido.
    const second = await createUser("company_admin", "admindos");
    const foreign = await act(orderVoidPost, other.id, key, second);
    expect([foreign.status, foreign.body.error?.code]).toEqual([409, "idempotency_conflict"]);
    expect(foreign.body.folio).toBeUndefined();
  });

  it("en curso responde 409 con Retry-After, y los bloqueos van de orden a reporte y a serie", async () => {
    const order = await createOrder();
    const report = (await draftReport(order.id)).body;
    const key = { clientOperationId: uuidv7() };
    let running: ReturnType<typeof act> | undefined;
    await sqlMigrator.begin(async (tx) => {
      await tx`select 1 from manufacturing_orders where id = ${order.id}::uuid for update`;
      running = act(reportConfirmPost, report.id, key);
      await waitForLock("select id from manufacturing_orders");
      const again = await act(reportConfirmPost, report.id, key);
      expect([again.status, again.body.error?.code]).toEqual([409, "idempotency_in_progress"]);
      expect(again.headers.get("Retry-After")).toBe("1");
      // Espera la orden sin haber tomado el reporte ni la serie.
      const free = await tx`select id from manufacturing_reports where id = ${report.id}::uuid for update nowait`;
      expect(free).toHaveLength(1);
      const series = await tx`
        select id from folio_series
        where tenant_id = ${admin.tenantId}::uuid and document_type = 'manufacturing_report'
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
        where tenant_id = ${admin.tenantId}::uuid and document_type = 'manufacturing_report' for update
      `;
      running = act(reportConfirmPost, second.id);
      await waitForLock("folio_series");
      await expect(
        tx.savepoint((inner) => inner`select id from manufacturing_orders where id = ${order.id}::uuid for update nowait`),
      ).rejects.toThrow(/could not obtain lock/);
      await expect(
        tx.savepoint((inner) => inner`select id from manufacturing_reports where id = ${second.id}::uuid for update nowait`),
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

  it("dos reportes finales de la misma orden a la vez: nunca terminan los dos", async () => {
    const finals = async (orderId: string) =>
      (
        await sqlMigrator`
          select id from manufacturing_reports
          where order_id = ${orderId}::uuid and report_type = 'final' and status = 'confirmado'
        `
      ).length;

    // Si los dos borradores ya existen, la regla 15 rechaza ambos.
    const order = await createOrder();
    const a = (await draftReport(order.id, { reportType: "final" })).body;
    const b = (await draftReport(order.id, { reportType: "final" })).body;
    const both = await Promise.all([act(reportConfirmPost, a.id), act(reportConfirmPost, b.id)]);
    expect(both.map((item) => item.status)).toEqual([409, 409]);
    expect(await finals(order.id)).toBe(0);
    // El mismo reporte final con dos identificadores: solo uno termina.
    expect((await act(reportDiscardPost, b.id)).status).toBe(200);
    const same = await Promise.all([act(reportConfirmPost, a.id), act(reportConfirmPost, a.id)]);
    expect(same.map((item) => item.status).sort()).toEqual([200, 409]);
    expect(await finals(order.id)).toBe(1);

    // Mientras un final se confirma, otro intento crea y confirma un segundo final: solo uno termina.
    const raced = await createOrder();
    const first = (await draftReport(raced.id, { reportType: "final" })).body;
    let winner: ReturnType<typeof act> | undefined;
    let rival: Promise<number> | undefined;
    await sqlMigrator.begin(async (tx) => {
      await tx`
        select id from folio_series
        where tenant_id = ${admin.tenantId}::uuid and document_type = 'manufacturing_report' for update
      `;
      winner = act(reportConfirmPost, first.id);
      await waitForLock("folio_series");
      rival = (async () => {
        const created = await draftReport(raced.id, { reportType: "final" }, admin);
        return created.status === 200 ? (await act(reportConfirmPost, created.body.id)).status : created.status;
      })();
      await waitForLock("select id from manufacturing_orders");
    });
    expect([(await winner)?.status, await rival]).toEqual([200, 409]);
    expect(await finals(raced.id)).toBe(1);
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
      expect([(await readOrder(order.id)).status, (await readReport(report.id)).status]).toEqual(
        confirmed?.status === 200 ? ["confirmado", "confirmado"] : ["anulado", "borrador"],
      );
    }
  });
});
