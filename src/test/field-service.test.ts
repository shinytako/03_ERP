import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as branchPost } from "@/app/api/t/[tenantId]/branches/route";
import { POST as itemConfirmPost } from "@/app/api/t/[tenantId]/catalog/[id]/confirm/route";
import { POST as itemVoidPost } from "@/app/api/t/[tenantId]/catalog/[id]/void/route";
import { POST as catalogPost } from "@/app/api/t/[tenantId]/catalog/route";
import { GET as classificationsGet } from "@/app/api/t/[tenantId]/catalog/classifications/route";
import { GET as unitsGet } from "@/app/api/t/[tenantId]/catalog/units/route";
import { POST as loadConfirmPost } from "@/app/api/t/[tenantId]/field-service/day-loads/[id]/confirm/route";
import { POST as loadDiscardPost } from "@/app/api/t/[tenantId]/field-service/day-loads/[id]/discard/route";
import {
  GET as loadGet,
  PATCH as loadPatch,
} from "@/app/api/t/[tenantId]/field-service/day-loads/[id]/route";
import { POST as loadVoidPost } from "@/app/api/t/[tenantId]/field-service/day-loads/[id]/void/route";
import { POST as loadsPost } from "@/app/api/t/[tenantId]/field-service/day-loads/route";
import {
  GET as reviewGet,
  POST as reviewPost,
} from "@/app/api/t/[tenantId]/field-service/days-review/route";
import { GET as partyDaysGet } from "@/app/api/t/[tenantId]/field-service/days/[partyId]/route";
import { GET as daysGet } from "@/app/api/t/[tenantId]/field-service/days/route";
import { POST as orderConfirmPost } from "@/app/api/t/[tenantId]/field-service/orders/[id]/confirm/route";
import { POST as orderDiscardPost } from "@/app/api/t/[tenantId]/field-service/orders/[id]/discard/route";
import {
  GET as orderReportsGet,
  POST as reportsPost,
} from "@/app/api/t/[tenantId]/field-service/orders/[id]/reports/route";
import {
  GET as orderGet,
  PATCH as orderPatch,
} from "@/app/api/t/[tenantId]/field-service/orders/[id]/route";
import { PUT as technicianPut } from "@/app/api/t/[tenantId]/field-service/orders/[id]/technician/route";
import { POST as orderVoidPost } from "@/app/api/t/[tenantId]/field-service/orders/[id]/void/route";
import {
  GET as ordersGet,
  POST as ordersPost,
} from "@/app/api/t/[tenantId]/field-service/orders/route";
import { GET as reconciliationGet } from "@/app/api/t/[tenantId]/field-service/reconciliation/route";
import { POST as reportConfirmPost } from "@/app/api/t/[tenantId]/field-service/reports/[id]/confirm/route";
import { POST as reportDiscardPost } from "@/app/api/t/[tenantId]/field-service/reports/[id]/discard/route";
import {
  GET as reportGet,
  PATCH as reportPatch,
} from "@/app/api/t/[tenantId]/field-service/reports/[id]/route";
import { POST as reportVoidPost } from "@/app/api/t/[tenantId]/field-service/reports/[id]/void/route";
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
import { POST as partiesPost } from "@/app/api/t/[tenantId]/parties/route";
import { POST as passwordPost } from "@/app/api/t/[tenantId]/password/change/route";
import { POST as userBlockPost } from "@/app/api/t/[tenantId]/users/[id]/block/route";
import { POST as userCreatePost } from "@/app/api/t/[tenantId]/users/route";
import { POST as loginPost } from "@/app/api/login/route";
import { issueLoginCsrfToken } from "@/core/auth/csrf";
import { closeValkey } from "@/core/auth/valkey";
import { createTenantWithAdmin } from "@/core/bootstrap/create-tenant";
import { closeDb } from "@/core/db/client";
import { runInTenantTx } from "@/core/db/tx";
import { uuidv7 } from "@/core/ids";
import { appSql, migratorSql, superSql } from "@/core/test/db";
import { testRfc } from "@/core/test/rfc";
import { FIELD_SERVICE_PERMISSIONS } from "@/modules/field-service/permissions";
import { FieldServiceService } from "@/modules/field-service/public";
import type { DayLoadRecord } from "@/modules/field-service/services/day-loads";
import type { DayPartyItem } from "@/modules/field-service/services/days";
import type { DaysReview } from "@/modules/field-service/services/days-review";
import type { OrderItem, OrderRecord } from "@/modules/field-service/services/orders";
import type { PartyDaysRecord } from "@/modules/field-service/services/party-days";
import type { ReconciliationItem } from "@/modules/field-service/services/reconciliation";
import type { ReportItem, ReportRecord } from "@/modules/field-service/services/reports";
import { withinOccurredWindow } from "@/modules/field-service/values";
import { InventoryService } from "@/modules/inventory/public";
import type { MovementRecord } from "@/modules/inventory/services/movements";

const origin = "https://localhost";
const PASSWORD = "nueva-clave-12";
const DAY_MS = 24 * 60 * 60 * 1000;
const NO_DAYS =
  "Este cliente no tiene días de servicio disponibles. Pide a Administración que cargue días.";
const TABLES = [
  "service_orders",
  "service_order_lines",
  "service_order_assignments",
  "service_reports",
  "service_report_lines",
  "service_day_loads",
  "service_day_balances",
  "service_day_ledger",
  "service_day_reviews",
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
type LineBody = { itemId: string; quantity: string };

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
    { params: Promise.resolve({ tenantId, id: options.id ?? "", partyId: options.id ?? "" }) },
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
        "x-real-ip": "10.10.10.90",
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

/** Mediodía de México de ese día. */
function noonOf(offsetDays: number): string {
  return `${dateOf(offsetDays)}T12:00:00-06:00`;
}

function ago(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

describe("servicio técnico", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  // Observa pg_stat_activity y envejece fechas de datos de prueba que ninguna ruta permite cambiar.
  const sqlSuper = superSql();
  let admin: Session;
  let adminB: Session;
  let captura: Session;
  let almacen: Session;
  let tecnico: Session;
  let tecnico2: Session;
  let lectura: Session;
  let north = "";
  let warehouse = "";
  let product = "";
  let product2 = "";
  let counter = 0;
  const reasons = new Map<string, string>();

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

  async function createItem(itemType: "producto" | "servicio"): Promise<string> {
    counter += 1;
    const units = await call<{ items: Array<{ id: string; code: string }> }>(unitsGet, admin);
    const classifications = await call<{ items: Array<{ id: string; code: string }> }>(
      classificationsGet,
      admin,
    );
    const created = await call<{ id: string }>(catalogPost, admin, {
      body: {
        sku: `ST-${counter}`,
        name: `Artículo ${counter}`,
        itemType,
        unitId: units.body.items.find((unit) => unit.code === "PZA")?.id,
        lotTracked: false,
        classificationId: classifications.body.items.find((item) => item.code === "GEN")?.id,
      },
    });
    expect(created.status).toBe(200);
    expect((await act(itemConfirmPost, created.body.id, {}, admin)).status).toBe(200);
    return created.body.id;
  }

  async function createParty(session = admin): Promise<string> {
    counter += 1;
    const created = await call<{ id: string }>(partiesPost, session, {
      body: { displayName: `Cliente ${counter}`, personType: "moral", origin: "nacional", rfc: testRfc("CLI") },
    });
    expect(created.status).toBe(200);
    expect((await act(partyConfirmPost, created.body.id, {}, session)).status).toBe(200);
    return created.body.id;
  }

  /** Operación idempotente: confirmar, descartar o anular. */
  function act<T = OrderRecord & ReportRecord & DayLoadRecord>(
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

  async function createLoad(
    partyId: string,
    days: string,
    expiresOn = dateOf(60),
    session = admin,
  ): Promise<DayLoadRecord> {
    const created = await call<DayLoadRecord>(loadsPost, session, {
      body: { partyId, days, expiresOn, reference: "V-100" },
    });
    expect(created.status).toBe(200);
    const confirmed = await act<DayLoadRecord>(loadConfirmPost, created.body.id, {}, session);
    expect(confirmed.status).toBe(200);
    return confirmed.body;
  }

  function orderBody(partyId: string, extra: Json = {}): Json {
    return { partyId, description: "Mantenimiento de equipo", lines: [], ...extra };
  }

  async function createOrder(
    partyId: string,
    options: { technician?: Session | null; confirm?: boolean; extra?: Json; branchId?: string } = {},
  ): Promise<OrderRecord> {
    const { technician = tecnico, confirm = true, extra, branchId } = options;
    const created = await call<OrderRecord>(ordersPost, branchId ? admin : captura, {
      branchId,
      body: orderBody(partyId, extra),
    });
    expect(created.status).toBe(200);
    const id = created.body.id;
    if (technician) {
      expect((await assign(id, technician.userId, undefined, branchId)).status).toBe(200);
    }
    if (confirm) {
      expect((await act(orderConfirmPost, id, {}, admin, branchId)).status).toBe(200);
    }
    return (await call<OrderRecord>(orderGet, admin, { id })).body;
  }

  function assign(id: string, userId: string, reason?: string, branchId?: string, session = admin) {
    return call<OrderRecord>(technicianPut, session, {
      method: "PUT",
      id,
      branchId,
      body: { userId, reason },
    });
  }

  function reportBody(extra: Json = {}): Json {
    return {
      occurredAt: ago(60_000),
      workDone: "Limpieza y ajuste",
      result: "resuelto",
      lines: [],
      ...extra,
    };
  }

  function draftReport(orderId: string, extra: Json = {}, session = tecnico) {
    return call<ReportRecord>(reportsPost, session, { id: orderId, body: reportBody(extra) });
  }

  async function createReport(
    orderId: string,
    extra: Json = {},
    session = tecnico,
  ): Promise<ReportRecord> {
    const created = await draftReport(orderId, extra, session);
    expect(created.status).toBe(200);
    const confirmed = await act<ReportRecord>(reportConfirmPost, created.body.id, {}, session);
    expect(confirmed.status).toBe(200);
    return confirmed.body;
  }

  /** Cliente con días y una orden confirmada para el técnico. */
  async function scenario(days = "5", lines: LineBody[] = []) {
    const partyId = await createParty();
    const load = await createLoad(partyId, days);
    const order = await createOrder(partyId, { extra: { lines } });
    return { partyId, load, order };
  }

  async function partyDays(partyId: string, session = admin): Promise<PartyDaysRecord> {
    const result = await call<PartyDaysRecord>(partyDaysGet, session, { id: partyId, query: "limit=100" });
    expect(result.status).toBe(200);
    return result.body;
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
        originType: "field_service",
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

  /** Cambia una fecha histórica sin disparar los triggers. Solo toca filas de las empresas de la prueba. */
  async function backdate(run: (tx: Parameters<Parameters<typeof sqlSuper.begin>[1]>[0]) => Promise<unknown>) {
    await sqlSuper.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await run(tx);
    });
  }

  /** Deja una carga vencida: confirmarla ya vencida se rechaza. */
  async function expireLoad(loadId: string, expiresOn: string) {
    await backdate(async (tx) => {
      await tx`update service_day_loads set expires_on = ${expiresOn}::date where id = ${loadId}::uuid`;
      await tx`update service_day_balances set expires_on = ${expiresOn}::date where load_id = ${loadId}::uuid`;
    });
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

  beforeAll(async () => {
    admin = await createAdmin("STA");
    adminB = await createAdmin("STB");
    const initial = await sqlMigrator<{ status: string }[]>`
      select status from tenant_modules
      where tenant_id = ${admin.tenantId}::uuid and module_key = 'field_service'
    `;
    expect(initial[0]?.status).toBe("inactivo");
    expect((await call(ordersGet, admin)).status).toBe(403);
    for (const session of [admin, adminB]) {
      for (const moduleKey of ["partners", "catalog", "inventory", "field_service"]) {
        expect(await setModule(session, moduleKey, "activo")).toBe(200);
      }
      for (const [documentType, prefix] of [
        ["field_service_order", "OS"],
        ["field_service_report", "RC"],
        ["field_service_day_load", "CD"],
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
    tecnico = await createUser("tecnico_campo", "tecnico1");
    tecnico2 = await createUser("tecnico_campo", "tecnico2");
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

  it("FORCE RLS en las nueve tablas y sin privilegios de borrado para erp_app", async () => {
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
    expect(rows).toHaveLength(9);
    for (const row of rows) {
      expect(row.forced).toBe(true);
      expect(row.deletes).toBe(false);
      expect(row.truncates).toBe(false);
      expect(row.updates).toBe(!["service_day_ledger", "service_day_reviews"].includes(row.relname));
    }
    await expect(sqlApp`update service_day_ledger set days = 9`).rejects.toThrow(/permission denied/);
    await expect(sqlApp`delete from service_day_ledger`).rejects.toThrow(/permission denied/);
    await expect(sqlApp`truncate service_day_ledger`).rejects.toThrow(/permission denied/);
    await expect(sqlApp`delete from service_orders`).rejects.toThrow(/permission denied/);
  });

  it("los 19 permisos quedan asignados por rol semilla según SPEC §3.3", async () => {
    const rows = await sqlMigrator<{ code: string; permissions: string[] }[]>`
      select r.code,
             array_agg(rp.permission_code order by rp.permission_code)
               filter (where rp.permission_code like 'field_service.%') as permissions
      from roles r left join role_permissions rp on rp.role_id = r.id
      where r.tenant_id = ${admin.tenantId}::uuid and r.is_seed
      group by r.code
    `;
    const of = (code: string) => rows.find((row) => row.code === code)?.permissions ?? null;
    expect(FIELD_SERVICE_PERMISSIONS).toHaveLength(19);
    expect(of("company_admin")).toEqual([...FIELD_SERVICE_PERMISSIONS].sort());
    expect(of("captura")).toEqual([
      "field_service.orders.draft",
      "field_service.orders.read_all",
      "field_service.reports.read",
    ]);
    expect(of("almacen")).toBeNull();
    expect(of("tecnico_campo")).toEqual([
      "field_service.orders.read",
      "field_service.reports.confirm",
      "field_service.reports.discard",
      "field_service.reports.draft",
      "field_service.reports.read",
    ]);
    expect(of("solo_lectura")).toEqual([
      "field_service.days.read",
      "field_service.orders.read_all",
      "field_service.reconciliation.read",
      "field_service.reports.read",
    ]);
  });

  it("flujo principal: orden, técnico, días y dos visitas que llevan la orden de pendiente a resuelta", async () => {
    const partyId = await createParty();
    const created = await call<OrderRecord>(ordersPost, captura, {
      body: orderBody(partyId, {
        serviceAddress: "Calle 1",
        siteContact: "Encargado",
        scheduledOn: dateOf(2),
        lines: [{ itemId: product, quantity: "1.50" }],
      }),
    });
    expect(created.status).toBe(200);
    expect(created.body).toMatchObject({ status: "borrador", folio: null, confirmedAt: null, progress: null });
    expect(created.body.lines[0]?.quantity).toBe("1.50");
    const id = created.body.id;
    expect((await act(orderConfirmPost, id, {}, captura)).status).toBe(403);

    await createLoad(partyId, "2");
    expect((await assign(id, tecnico.userId)).body.technicianName).toBe("Cuenta tecnico1");
    const confirmed = await act<OrderRecord>(orderConfirmPost, id);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.folio).toMatch(/^OS-[0-9]{6}$/);
    expect(Date.now() - new Date(confirmed.body.confirmedAt ?? 0).getTime()).toBeLessThan(60_000);
    expect(confirmed.body).toMatchObject({ status: "confirmado", progress: "sin_visita" });
    expect(confirmed.body.lines[0]).toMatchObject({ sku: "ST-1", unitCode: "PZA" });

    const seen = await call<OrderRecord>(orderGet, tecnico, { id });
    expect(seen.body).toMatchObject({ availableDays: "2", hasUsableDays: true });
    expect((await call(orderGet, tecnico2, { id })).status).toBe(404);
    const other = await call<Page<OrderItem>>(ordersGet, tecnico2, { query: "limit=100" });
    expect(other.body.items.some((item) => item.id === id)).toBe(false);
    const own = await call<Page<OrderItem>>(ordersGet, tecnico, { query: "limit=100" });
    expect(own.body.items.some((item) => item.id === id)).toBe(true);

    const first = await createReport(id, { occurredAt: ago(3_600_000), result: "pendiente" });
    expect((await call<OrderRecord>(orderGet, admin, { id })).body.progress).toBe("pendiente");
    const second = await createReport(id, { receivedByName: "Quien recibe" });
    expect([first.folio, second.folio].every((folio) => /^RC-[0-9]{6}$/.test(folio ?? ""))).toBe(true);
    expect(first.folio).not.toBe(second.folio);
    const after = await call<OrderRecord>(orderGet, admin, { id });
    expect(after.body).toMatchObject({ status: "confirmado", progress: "resuelta", availableDays: "0" });
    const reports = await call<Page<ReportItem>>(orderReportsGet, lectura, { id });
    expect(reports.body.items.map((item) => item.folio)).toEqual([second.folio, first.folio]);

    // Un `resuelto` no impide otra visita y manda la fecha del hecho, no la de captura.
    await createLoad(partyId, "1");
    await createReport(id, { occurredAt: ago(7_200_000), result: "pendiente" });
    expect((await call<OrderRecord>(orderGet, admin, { id })).body.progress).toBe("resuelta");
  });

  it("orden: mínimos, cliente, partidas, cantidades y sucursal", async () => {
    const partyId = await createParty();
    const status = async (extra: Json) =>
      (await call(ordersPost, captura, { body: orderBody(partyId, extra) })).status;
    expect(await status({ description: "  " })).toBe(400);
    expect(await status({ partyId: null })).toBe(400);
    expect(await status({ partyId: uuidv7() })).toBe(404);
    expect(await status({ scheduledOn: "2026-02-31" })).toBe(400);
    expect(await status({ confirmedAt: "2020-01-01" })).toBe(400);
    for (const quantity of ["0", "-1", "1.1234567", "1e3", "01", "", "1,000", "1000000000000"]) {
      expect(await status({ lines: [{ itemId: product, quantity }] })).toBe(400);
    }
    expect(await status({ lines: [{ itemId: product, quantity: 1 }] })).toBe(400);
    expect(await status({ lines: [{ itemId: uuidv7(), quantity: "1" }] })).toBe(404);
    expect(await status({ lines: [{ itemId: await createItem("servicio"), quantity: "0.000001" }] })).toBe(200);

    const unconfirmed = await call<{ id: string }>(partiesPost, admin, {
      body: { displayName: "Sin confirmar", personType: "moral", origin: "nacional", rfc: testRfc("SIN") },
    });
    expect(await status({ partyId: unconfirmed.body.id })).toBe(404);

    const body = orderBody(partyId);
    expect((await call(ordersPost, captura, { body, branchId: null })).status).toBe(400);
    expect((await call(ordersPost, captura, { body, branchId: north })).status).toBe(403);

    const draft = await createOrder(partyId, { confirm: false, technician: null });
    const patch = (extra: Json, branchId?: string) =>
      call<OrderRecord>(orderPatch, branchId ? admin : captura, {
        method: "PATCH",
        id: draft.id,
        branchId,
        body: orderBody(partyId, extra),
      });
    expect((await patch({ lines: [{ itemId: product, quantity: "4" }] })).body.lines).toHaveLength(1);
    const replaced = await patch({ lines: [{ itemId: product2, quantity: "2" }] });
    expect(replaced.body.lines.map((line) => [line.itemId, line.quantity])).toEqual([[product2, "2"]]);
    // La sucursal del documento manda, aunque la cuenta tenga asignada la otra.
    expect((await patch({}, north)).status).toBe(409);
    expect((await act(orderConfirmPost, draft.id, {}, admin, north)).status).toBe(409);
    // Se confirma sin técnico y sin partidas.
    expect((await patch({})).body.lines).toEqual([]);
    expect((await act(orderConfirmPost, draft.id)).status).toBe(200);
  });

  it("orden confirmada: no se edita ni cambia su fecha programada; se anula y se da de alta otra", async () => {
    const partyId = await createParty();
    const order = await createOrder(partyId, { extra: { scheduledOn: dateOf(1) } });
    const edited = await call(orderPatch, admin, {
      method: "PATCH",
      id: order.id,
      body: orderBody(partyId, { scheduledOn: dateOf(5) }),
    });
    expect(edited.status).toBe(409);
    expect((await act(orderVoidPost, order.id, { reason: " " })).status).toBe(400);
    const voided = await act<OrderRecord>(orderVoidPost, order.id, { reason: "Cambio de fecha" });
    expect(voided.body).toMatchObject({ status: "anulado", folio: order.folio });
    expect((await act(orderVoidPost, order.id, { reason: "Otra vez" })).status).toBe(409);
    const replacement = await createOrder(partyId, { extra: { scheduledOn: dateOf(5) } });
    expect(replacement.scheduledOn).toBe(dateOf(5));
    expect(replacement.folio).not.toBe(order.folio);
  });

  it("técnico: una responsable vigente, reasignar exige motivo y conserva la historia", async () => {
    const partyId = await createParty();
    const order = await createOrder(partyId, { technician: null, confirm: false });
    expect((await assign(order.id, tecnico.userId, undefined, undefined, captura)).status).toBe(403);
    expect((await assign(order.id, adminB.userId)).status).toBe(404);
    expect((await assign(order.id, tecnico.userId)).status).toBe(200);
    expect((await assign(order.id, tecnico.userId, "Mismo")).status).toBe(409);
    expect((await assign(order.id, tecnico2.userId)).status).toBe(400);
    expect((await act(orderConfirmPost, order.id)).status).toBe(200);
    const moved = await assign(order.id, tecnico2.userId, "Vacaciones");
    expect(moved.body.technicianId).toBe(tecnico2.userId);
    const audit = (await auditOf(order.id)).find(
      (row) => row.action === "service_order.technician_reassigned",
    );
    expect(audit).toMatchObject({
      reason: "Vacaciones",
      metadata: { previousUserId: tecnico.userId, userId: tecnico2.userId },
    });
    const history = await sqlMigrator<{ user_id: string; active: boolean }[]>`
      select user_id, revoked_at is null as active from service_order_assignments
      where order_id = ${order.id}::uuid order by created_at
    `;
    expect(history.map((row) => [row.user_id, row.active])).toEqual([
      [tecnico.userId, false],
      [tecnico2.userId, true],
    ]);

    // Cuenta bloqueada o sin la sucursal de la orden, y orden cerrada.
    const blocked = await createUser("tecnico_campo", "bloqueado");
    expect(
      (await call(userBlockPost, admin, { id: blocked.userId, body: { reason: "Baja" } })).status,
    ).toBe(200);
    expect((await assign(order.id, blocked.userId, "Cambio")).status).toBe(409);
    const inNorth = await createOrder(partyId, { technician: null, confirm: false, branchId: north });
    expect((await assign(inNorth.id, tecnico.userId, undefined, north)).status).toBe(409);
    expect((await act(orderDiscardPost, inNorth.id, {}, admin, north)).status).toBe(200);
    expect((await assign(inNorth.id, admin.userId, undefined, north)).status).toBe(409);
    expect((await act(orderVoidPost, order.id, { reason: "Cierre" })).status).toBe(200);
    expect((await assign(order.id, tecnico.userId, "Cambio")).status).toBe(409);
  });

  it("reporte: solo el responsable, sobre una orden confirmada, y Administración no es excepción", async () => {
    const partyId = await createParty();
    await createLoad(partyId, "5");
    const draftOrder = await createOrder(partyId, { confirm: false });
    expect((await draftReport(draftOrder.id)).status).toBe(409);
    expect((await act(orderDiscardPost, draftOrder.id)).status).toBe(200);
    expect((await draftReport(draftOrder.id)).status).toBe(409);
    const voidedOrder = await createOrder(partyId);
    expect((await act(orderVoidPost, voidedOrder.id, { reason: "Baja" })).status).toBe(200);
    expect((await draftReport(voidedOrder.id)).status).toBe(409);

    const order = await createOrder(partyId);
    expect((await draftReport(order.id, {}, admin)).status).toBe(403);
    expect((await draftReport(order.id, {}, tecnico2)).status).toBe(404);
    expect((await draftReport(order.id, { result: "otro" })).status).toBe(400);
    expect((await draftReport(order.id, { occurredAt: "ayer" })).status).toBe(400);
    const unassigned = await createOrder(partyId, { technician: null });
    expect((await draftReport(unassigned.id, {}, admin)).status).toBe(403);

    const report = await draftReport(order.id, { workDone: null, result: null });
    expect(report.status).toBe(200);
    expect(report.body.operable).toBe(true);
    const id = report.body.id;
    expect((await act(reportConfirmPost, id, {}, admin)).status).toBe(403);
    expect((await act(reportConfirmPost, id, {}, tecnico2)).status).toBe(404);
    // Faltan trabajo y resultado: sigue en borrador y no descuenta.
    expect((await act(reportConfirmPost, id, {}, tecnico)).status).toBe(400);
    const patch = (extra: Json, session = tecnico) =>
      call<ReportRecord>(reportPatch, session, { method: "PATCH", id, body: reportBody(extra) });
    expect((await patch({}, admin)).status).toBe(403);
    expect((await patch({ lines: [{ itemId: product, quantity: "3" }] })).body.lines).toHaveLength(1);
    expect((await partyDays(partyId)).available).toBe("5");
    expect((await act(reportConfirmPost, id, {}, tecnico)).status).toBe(200);
    expect((await partyDays(partyId)).available).toBe("4");
    expect((await patch({})).status).toBe(409);
    expect((await act(reportDiscardPost, id, {}, tecnico)).status).toBe(409);
    expect((await act(reportConfirmPost, id, {}, tecnico)).status).toBe(409);
  });

  it("fecha del hecho: ni futura ni anterior a 7 días, con el límite exacto aceptado", async () => {
    const confirmedAt = "2026-12-29T18:00:00.000Z";
    expect(withinOccurredWindow("2026-12-22T18:00:00.000Z", confirmedAt)).toBe(true);
    expect(withinOccurredWindow("2026-12-22T17:59:59.999Z", confirmedAt)).toBe(false);
    expect(withinOccurredWindow(confirmedAt, confirmedAt)).toBe(true);
    expect(withinOccurredWindow("2026-12-29T18:00:00.001Z", confirmedAt)).toBe(false);

    const { order, partyId } = await scenario("5");
    const confirmAt = async (occurredAt: string) => {
      const created = await draftReport(order.id, { occurredAt });
      expect(created.status).toBe(200);
      return act<ReportRecord>(reportConfirmPost, created.body.id, {}, tecnico);
    };
    expect((await confirmAt(ago(7 * DAY_MS - 60_000))).status).toBe(200);
    expect((await confirmAt(ago(7 * DAY_MS + 1_000))).status).toBe(400);
    expect((await confirmAt(ago(-600_000))).status).toBe(400);
    expect((await partyDays(partyId)).available).toBe("4");
  });

  it("reasignar con borrador abierto: el anterior ya no lo opera, el nuevo tampoco y Administración lo descarta", async () => {
    const { order } = await scenario("3");
    const abandoned = (await draftReport(order.id)).body;
    expect((await assign(order.id, tecnico2.userId, "Cambio de ruta")).status).toBe(200);
    const patch = (session: Session) =>
      call(reportPatch, session, { method: "PATCH", id: abandoned.id, body: reportBody() });

    // Para el técnico anterior la orden ya es ajena: responde como inexistente.
    expect((await patch(tecnico)).status).toBe(404);
    expect((await act(reportConfirmPost, abandoned.id, {}, tecnico)).status).toBe(404);
    expect((await act(reportDiscardPost, abandoned.id, {}, tecnico)).status).toBe(404);
    expect((await call(orderGet, tecnico, { id: order.id })).status).toBe(404);
    expect((await call(reportGet, tecnico, { id: abandoned.id })).status).toBe(404);
    expect((await patch(tecnico2)).status).toBe(403);
    expect((await act(reportConfirmPost, abandoned.id, {}, tecnico2)).status).toBe(403);
    expect((await act(reportDiscardPost, abandoned.id, {}, tecnico2)).status).toBe(403);

    // El autor que conserva `orders.read_all` tampoco lo opera: la regla es la responsabilidad.
    const own = await createReport(order.id, {}, tecnico2);
    expect(own.status).toBe("confirmado");
    expect((await call<ReportRecord>(reportGet, admin, { id: abandoned.id })).body.operable).toBe(false);
    const discarded = await act<ReportRecord>(reportDiscardPost, abandoned.id);
    expect(discarded.body).toMatchObject({ status: "descartado", folio: null });
    expect((await auditOf(abandoned.id)).map((row) => row.action)).toEqual([
      "service_report.created",
      "service_report.discarded",
    ]);
    // El técnico descarta el suyo mientras sea responsable.
    const mine = (await draftReport(order.id, {}, tecnico2)).body;
    expect((await act(reportDiscardPost, mine.id, {}, tecnico2)).status).toBe(200);
  });

  it("descartar y anular dejan bitácora y no borran la fila", async () => {
    const { order, load } = await scenario("2");
    const draft = await createOrder(order.partyId, { confirm: false, technician: null });
    expect((await act(orderDiscardPost, order.id)).status).toBe(409);
    expect((await act(orderDiscardPost, draft.id)).body).toMatchObject({ status: "descartado", folio: null });
    expect((await act(orderConfirmPost, draft.id)).status).toBe(409);
    const report = await createReport(order.id);
    expect((await act(reportVoidPost, report.id, { reason: "" })).status).toBe(400);
    expect((await act(reportVoidPost, report.id, { reason: "Error" }, tecnico)).status).toBe(403);
    expect((await act(reportVoidPost, report.id, { reason: "Error de captura" })).status).toBe(200);
    expect((await act(orderVoidPost, order.id, { reason: "Cancelada" })).status).toBe(200);
    expect((await act(loadVoidPost, load.id, { reason: "Venta cancelada" })).status).toBe(200);

    const last = async (id: string) => (await auditOf(id)).at(-1);
    expect(await last(draft.id)).toMatchObject({ action: "service_order.discarded" });
    expect(await last(report.id)).toMatchObject({
      action: "service_report.voided",
      reason: "Error de captura",
    });
    expect(await last(order.id)).toMatchObject({ action: "service_order.voided", reason: "Cancelada" });
    expect(await last(load.id)).toMatchObject({ action: "service_day_load.voided", reason: "Venta cancelada" });
    const confirmedAudit = (await auditOf(report.id)).find(
      (row) => row.action === "service_report.confirmed",
    );
    expect(confirmedAudit?.metadata).toMatchObject({ dayLoadId: load.id, dayLoadFolio: load.folio });
    expect(confirmedAudit?.metadata).toHaveProperty("occurredAt");
    expect(confirmedAudit?.metadata).toHaveProperty("confirmedAt");
    const rows = await sqlMigrator<{ status: string }[]>`
      select status from service_orders where id in (${draft.id}::uuid, ${order.id}::uuid)
      union all select status from service_reports where id = ${report.id}::uuid
    `;
    expect(rows.map((row) => row.status).sort()).toEqual(["anulado", "anulado", "descartado"]);
  });

  it("anular una orden con Almacén activo: exige anular antes reportes y movimientos vigentes", async () => {
    const { order } = await scenario("2");
    const folio = order.folio ?? "";
    const report = await createReport(order.id);
    const exit = await movement("salida", folio, "1");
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

  it("anular una orden con Almacén inactivo: no consulta movimientos y sí comprueba reportes", async () => {
    const { order } = await scenario("2");
    await movement("salida", order.folio ?? "", "1");
    const withReport = await createOrder(order.partyId);
    await createReport(withReport.id);
    const spy = vi.spyOn(InventoryService, "listMovementsByOrigin");
    try {
      expect(await setModule(admin, "inventory", "inactivo")).toBe(200);
      expect((await act(orderVoidPost, order.id, { reason: "Cancelada" })).status).toBe(200);
      expect((await act(orderVoidPost, withReport.id, { reason: "Cancelada" })).status).toBe(409);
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
    const partyId = await createParty();
    await createOrder(partyId);
    const series = await call<{ id: string }>(seriesPost, admin, {
      branchId: north,
      body: { branchId: north, documentType: "field_service_order", prefix: "OS", padLength: 6 },
    });
    expect(series.status).toBe(200);
    const order = await createOrder(partyId, { technician: null, confirm: false, branchId: north });
    const rejected = await act(orderConfirmPost, order.id, {}, admin, north);
    expect(rejected.status).toBe(409);
    expect(rejected.body.error?.message).toContain("prefijo");
    const next = await sqlMigrator<{ next_number: string }[]>`
      select next_number::text as next_number from folio_series where id = ${series.body.id}::uuid
    `;
    expect(next[0]?.next_number).toBe("1");
    expect((await call<OrderRecord>(orderGet, admin, { id: order.id })).body.status).toBe("borrador");

    const changed = await call(seriesPatch, admin, {
      method: "PATCH",
      id: series.body.id,
      branchId: north,
      body: { prefix: "OSN", padLength: 6, status: "activa" },
    });
    expect(changed.status).toBe(200);
    const confirmed = await act<OrderRecord>(orderConfirmPost, order.id, {}, admin, north);
    expect(confirmed.body.folio).toBe("OSN-000001");
  });

  it("sin serie activa no se confirma y nada cambia", async () => {
    const partyId = await createParty();
    const load = await call<DayLoadRecord>(loadsPost, admin, {
      branchId: north,
      body: { partyId, days: "1", expiresOn: dateOf(10) },
    });
    expect(load.status).toBe(200);
    expect((await act(loadConfirmPost, load.body.id, {}, admin, north)).status).toBe(409);
    expect((await partyDays(partyId)).available).toBe("0");

    // Orden de Norte, cuya sucursal no tiene serie de reportes: el día no se descuenta.
    await createLoad(partyId, "1");
    const order = await createOrder(partyId, { technician: admin, branchId: north });
    const report = await call<ReportRecord>(reportsPost, admin, {
      id: order.id,
      branchId: north,
      body: reportBody(),
    });
    expect(report.status).toBe(200);
    expect((await act(reportConfirmPost, report.body.id, {}, admin, north)).status).toBe(409);
    expect((await call<ReportRecord>(reportGet, admin, { id: report.body.id })).body.status).toBe("borrador");
    expect((await partyDays(partyId)).available).toBe("1");
  });

  it("la base impide reescribir una orden, un reporte, una carga y sus partidas", async () => {
    const { order, load } = await scenario("2", [{ itemId: product, quantity: "1" }]);
    const report = await createReport(order.id, { lines: [{ itemId: product, quantity: "1" }] });
    const fails = (run: Parameters<typeof asApp>[1]) => expect(asApp(admin, run)).rejects;
    await fails((tx) => tx`update service_orders set scheduled_on = now() where id = ${order.id}::uuid`).toThrow(
      /invalid service document transition/,
    );
    await fails((tx) => tx`update service_orders set status = 'anulado' where id = ${order.id}::uuid`).toThrow(
      /void requires a reason/,
    );
    await fails(async (tx) => {
      await tx`select set_config('app.void_reason', 'x', true)`;
      await tx`update service_orders set status = 'anulado', folio = 'X-1' where id = ${order.id}::uuid`;
    }).toThrow(/void cannot rewrite/);
    await fails((tx) => tx`update service_reports set work_done = 'x' where id = ${report.id}::uuid`).toThrow(
      /invalid service document transition/,
    );
    await fails((tx) => tx`update service_day_loads set days = 99 where id = ${load.id}::uuid`).toThrow(
      /invalid service document transition/,
    );
    await fails((tx) => tx`update service_order_lines set quantity = 9 where order_id = ${order.id}::uuid`).toThrow(
      /service lines locked/,
    );
    await fails((tx) => tx`update service_report_lines set quantity = 9 where report_id = ${report.id}::uuid`).toThrow(
      /service lines locked/,
    );
    await fails((tx) => tx`update service_day_balances set remaining = 3 where load_id = ${load.id}::uuid`).toThrow(
      /does not match its load/,
    );
    await fails((tx) => tx`update service_day_balances set remaining = -1 where load_id = ${load.id}::uuid`).toThrow(
      /service_day_balances_remaining_chk/,
    );
    await fails(
      (tx) => tx`update service_order_assignments set user_id = ${admin.userId}::uuid where order_id = ${order.id}::uuid`,
    ).toThrow(/service assignment locked/);
  });

  it("cargas: solo Administración, días enteros, vencimiento vigente e historial", async () => {
    const partyId = await createParty();
    const body = { partyId, days: "3", expiresOn: dateOf(30), reference: "V-1" };
    for (const session of [captura, tecnico, lectura]) {
      expect((await call(loadsPost, session, { body })).status).toBe(403);
    }
    const status = async (extra: Json) =>
      (await call(loadsPost, admin, { body: { ...body, ...extra } })).status;
    for (const days of ["0", "-1", "1.5", "1.0", "", "uno"]) {
      expect(await status({ days })).toBe(400);
    }
    expect(await status({ expiresOn: dateOf(-1) })).toBe(400);
    expect(await status({ expiresOn: null })).toBe(400);
    expect(await status({ expiresOn: "2026-13-01" })).toBe(400);
    expect(await status({ partyId: uuidv7() })).toBe(404);

    const draft = await call<DayLoadRecord>(loadsPost, admin, { body });
    expect(draft.body).toMatchObject({ status: "borrador", folio: null, remaining: null });
    expect((await partyDays(partyId)).available).toBe("0");
    const patched = await call<DayLoadRecord>(loadPatch, admin, {
      method: "PATCH",
      id: draft.body.id,
      body: { ...body, days: "4", expiresOn: dateOf() },
    });
    expect(patched.body.days).toBe("4");
    // El último día de vigencia todavía se puede confirmar.
    const confirmed = await act<DayLoadRecord>(loadConfirmPost, draft.body.id);
    expect(confirmed.body).toMatchObject({ status: "confirmado", remaining: "4", expired: false });
    expect(confirmed.body.folio).toMatch(/^CD-[0-9]{6}$/);
    expect(
      (await call(loadPatch, admin, { method: "PATCH", id: draft.body.id, body })).status,
    ).toBe(409);
    expect((await act(loadDiscardPost, draft.body.id)).status).toBe(409);

    const other = await call<DayLoadRecord>(loadsPost, admin, { body });
    expect((await act(loadDiscardPost, other.body.id)).body.status).toBe("descartado");
    expect((await call<DayLoadRecord>(loadGet, lectura, { id: draft.body.id })).status).toBe(200);
    const seen = await partyDays(partyId, lectura);
    expect(seen).toMatchObject({ available: "4", nextExpiry: dateOf(), expired: "0" });
    expect(seen.ledger.items.map((entry) => [entry.entryType, entry.days, entry.remainingAfter])).toEqual([
      ["carga", "4", "4"],
    ]);
    const cursorPage = await call<Page<DayPartyItem>>(daysGet, lectura, { query: "limit=1" });
    expect(cursorPage.body.items).toHaveLength(1);
    expect(cursorPage.body.next_cursor).not.toBeNull();
  });

  it("consumo: usa primero la carga que vence antes y, a igual vencimiento, la confirmada antes", async () => {
    const partyId = await createParty();
    const late = await createLoad(partyId, "1", dateOf(60));
    const soon = await createLoad(partyId, "1", dateOf(10));
    // Creada antes, pero confirmada después que la otra del mismo vencimiento.
    const slow = await call<DayLoadRecord>(loadsPost, admin, {
      body: { partyId, days: "1", expiresOn: dateOf(30) },
    });
    const quick = await createLoad(partyId, "1", dateOf(30));
    expect((await act(loadConfirmPost, slow.body.id)).status).toBe(200);
    const order = await createOrder(partyId);
    const used: Array<string | null> = [];
    for (let index = 0; index < 4; index += 1) {
      await createReport(order.id);
      used.push((await partyDays(partyId)).ledger.items[0]?.loadFolio ?? null);
    }
    const slowFolio = (await call<DayLoadRecord>(loadGet, admin, { id: slow.body.id })).body.folio;
    expect(used).toEqual([soon.folio, quick.folio, slowFolio, late.folio]);
    const rejected = await draftReport(order.id);
    expect(rejected.status).toBe(409);
    expect(rejected.body.error?.message).toBe(NO_DAYS);
    const record = await call<OrderRecord>(orderGet, tecnico, { id: order.id });
    expect(record.body).toMatchObject({ availableDays: "0", hasUsableDays: false });
  });

  it("vigencia: el último día se acepta; el siguiente se rechaza y los vencidos se muestran aparte", async () => {
    const partyId = await createParty();
    const order = await createOrder(partyId);
    expect((await draftReport(order.id)).body.error?.message).toBe(NO_DAYS);

    const load = await createLoad(partyId, "3", dateOf(5));
    const pending = (await draftReport(order.id)).body;
    await expireLoad(load.id, dateOf(-1));
    expect(await partyDays(partyId)).toMatchObject({ available: "0", nextExpiry: null, expired: "3" });
    // Ya no hay días para hoy: ni borrador nuevo ni confirmar el que estaba abierto.
    expect((await draftReport(order.id)).body.error?.message).toBe(NO_DAYS);
    const late = await act(reportConfirmPost, pending.id, {}, tecnico);
    expect(late.status).toBe(409);
    expect(late.body.error?.message).toBe(NO_DAYS);
    const moved = await call<ReportRecord>(reportPatch, tecnico, {
      method: "PATCH",
      id: pending.id,
      body: reportBody({ occurredAt: ago(60_000) }),
    });
    expect(moved.status).toBe(409);

    // La fecha del hecho cae en el último día de vigencia: se acepta aunque hoy ya venció.
    const seen = await call<OrderRecord>(orderGet, tecnico, { id: order.id });
    expect(seen.body).toMatchObject({ availableDays: "0", hasUsableDays: true });
    const report = await createReport(order.id, { occurredAt: noonOf(-1) });
    expect((await partyDays(partyId)).expired).toBe("2");
    // Al anular, el día regresa a su carga como vencido.
    expect((await act(reportVoidPost, report.id, { reason: "Error" })).status).toBe(200);
    expect(await partyDays(partyId)).toMatchObject({ available: "0", expired: "3" });

    // Vencida fuera de la ventana de 7 días: el botón de nuevo reporte queda deshabilitado.
    await expireLoad(load.id, dateOf(-9));
    expect((await call<OrderRecord>(orderGet, tecnico, { id: order.id })).body.hasUsableDays).toBe(false);
  });

  it("días: borrador y descarte no descuentan, anular devuelve y una carga usada no se anula", async () => {
    const { partyId, load, order } = await scenario("2");
    const first = (await draftReport(order.id)).body;
    const second = (await draftReport(order.id)).body;
    expect((await partyDays(partyId)).available).toBe("2");
    expect((await act(reportDiscardPost, first.id, {}, tecnico)).status).toBe(200);
    expect((await partyDays(partyId)).available).toBe("2");
    expect((await act(reportConfirmPost, second.id, {}, tecnico)).status).toBe(200);
    expect((await partyDays(partyId)).available).toBe("1");
    expect((await act(loadVoidPost, load.id, { reason: "Error" })).status).toBe(409);
    expect((await act(reportVoidPost, second.id, { reason: "Error" })).status).toBe(200);
    expect((await partyDays(partyId)).available).toBe("2");
    expect((await act(loadVoidPost, load.id, { reason: " " })).status).toBe(400);
    const voided = await act<DayLoadRecord>(loadVoidPost, load.id, { reason: "Error" });
    expect(voided.body).toMatchObject({ status: "anulado", remaining: "0" });
    const record = await partyDays(partyId);
    expect(record.available).toBe("0");
    expect(record.ledger.items.map((entry) => [entry.entryType, entry.remainingAfter]).reverse()).toEqual([
      ["carga", "2"],
      ["consumo", "1"],
      ["devolucion", "2"],
      ["anulacion", "0"],
    ]);
    expect(record.ledger.items[1]?.reportFolio).toMatch(/^RC-/);
  });

  it("conciliación: iguales, con diferencia, entradas que restan, anulados y otros módulos", async () => {
    const { order, partyId } = await scenario("5", [{ itemId: product, quantity: "99" }]);
    const folio = order.folio ?? "";
    // Sin material ni movimientos: conciliada. Lo previsto no cuenta.
    expect(await reconciled(order.id)).toMatchObject({ result: "conciliada", products: [] });

    const report = await createReport(order.id, { lines: [{ itemId: product, quantity: "3" }] });
    const before = await sqlMigrator<{ quantity: string }[]>`
      select quantity from inventory_balances where product_id = ${product}::uuid
    `;
    expect(await reconciled(order.id)).toMatchObject({
      result: "con_diferencia",
      products: [{ sku: "ST-1", used: "3", net: "0", difference: "3" }],
    });
    // Confirmar el reporte y conciliar no movieron existencia.
    const after = await sqlMigrator<{ quantity: string }[]>`
      select quantity from inventory_balances where product_id = ${product}::uuid
    `;
    expect(after).toEqual(before);

    const exit = await movement("salida", folio, "5");
    const entry = await movement("entrada", folio, "2.0");
    const matched = await reconciled(order.id);
    expect(matched).toMatchObject({
      result: "conciliada",
      movementFolios: [exit.folio, entry.folio],
      adjustmentFolios: [],
    });
    expect(Number(matched?.products[0]?.net)).toBe(3);
    expect(JSON.stringify(matched)).not.toMatch(/cost|amount|party/i);

    // Un movimiento anulado y su contra-movimiento no cuentan.
    const extra = await movement("salida", folio, "4");
    expect((await reconciled(order.id))?.result).toBe("con_diferencia");
    await voidMovement(extra.id);
    expect((await reconciled(order.id))?.result).toBe("conciliada");
    // El mismo folio con origen de otro módulo no entra.
    await movement("salida", folio, "7", { originType: "repair" });
    expect((await reconciled(order.id))?.result).toBe("conciliada");

    // Un reporte anulado deja de sumar.
    expect((await act(reportVoidPost, report.id, { reason: "Error" })).status).toBe(200);
    expect(await reconciled(order.id)).toMatchObject({
      result: "con_diferencia",
      products: [{ itemId: product, sku: "ST-1", used: "0" }],
    });

    // Anulada desaparece, aunque después reciba un movimiento con su folio.
    const cancelled = await createOrder(partyId);
    expect((await act(orderVoidPost, cancelled.id, { reason: "Baja" })).status).toBe(200);
    await movement("salida", cancelled.folio ?? "", "1");
    expect(await reconciled(cancelled.id)).toBeUndefined();
    const draft = await createOrder(partyId, { confirm: false });
    expect(await reconciled(draft.id)).toBeUndefined();
  });

  it("conciliación: un ajuste vigente no se suma y deja la orden por revisar", async () => {
    const { order } = await scenario("2");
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
    const { order } = await scenario("2");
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
    const listed = await listConfirmed(admin);
    const used = listed.find((item) => item.orderId === order.id)?.usedItems ?? [];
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
    const page = await call<Page<ReconciliationItem>>(reconciliationGet, admin, {
      query: `from=${dateOf(-1)}&to=${dateOf(1)}&limit=2`,
    });
    expect(page.body.items.map((item) => item.orderId)).toEqual(all.slice(0, 2).map((item) => item.orderId));
    const next = await call<Page<ReconciliationItem>>(reconciliationGet, admin, {
      query: `from=${dateOf(-1)}&to=${dateOf(1)}&limit=2&cursor=${page.body.next_cursor}`,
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

    // El módulo no nombra tablas de Terceros, Catálogo ni Almacén.
    const root = path.join(process.cwd(), "src", "modules", "field-service");
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((name) =>
      /\.(ts|tsx|sql)$/.test(name),
    );
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      expect(readFileSync(path.join(root, file), "utf8")).not.toMatch(
        /\b(from|join|update|into|references)\s+(parties|catalog_\w+|inventory_\w+|warehouses|user_warehouses|movement_reasons)\b/i,
      );
    }
  });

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
          const page = await FieldServiceService.listConfirmedOrders(tx, context, {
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

  it("listConfirmedOrders: solo confirmadas de sucursales asignadas, sin datos personales", async () => {
    const { order } = await scenario("3");
    await createReport(order.id, { lines: [{ itemId: product, quantity: "1.5" }] });
    await createReport(order.id, { lines: [{ itemId: product, quantity: "0.25" }] });
    // Basta el permiso del llamador: Almacén no tiene ninguno de este módulo.
    const items = await listConfirmed(almacen);
    const found = items.find((item) => item.orderId === order.id);
    expect(Object.keys(found ?? {}).sort()).toEqual(["branchId", "confirmedAt", "folio", "orderId", "usedItems"]);
    expect(found?.usedItems).toEqual([
      { itemId: product, itemType: "producto", sku: "ST-1", itemName: "Artículo 1", unitCode: "PZA", quantity: "1.75" },
    ]);
    expect(items.every((item) => item.branchId === admin.branchId)).toBe(true);
    expect((await listConfirmed(admin)).some((item) => item.branchId === north)).toBe(true);
    const states = await sqlMigrator<{ status: string }[]>`
      select distinct status from service_orders where id in ${sqlMigrator(items.map((item) => item.orderId))}
    `;
    expect(states).toEqual([{ status: "confirmado" }]);
    expect(await listConfirmed(adminB)).toEqual([]);
    expect(await listConfirmed(admin, { from: "2020-01-01", to: "2020-01-31" })).toEqual([]);
    await expect(listConfirmed(admin, { from: dateOf(1), to: dateOf() })).rejects.toMatchObject({ status: 400 });
    await expect(listConfirmed(admin, { from: "hoy" })).rejects.toMatchObject({ status: 400 });
    expect(await setModule(adminB, "field_service", "inactivo")).toBe(200);
    await expect(listConfirmed(adminB)).rejects.toMatchObject({ status: 403 });
    expect((await call(ordersGet, adminB)).status).toBe(403);
    expect(await setModule(adminB, "field_service", "activo")).toBe(200);
  });

  it("folios de origen: Almacén lista los de Servicio técnico sin permiso de ese módulo", async () => {
    const { order } = await scenario("3");
    const listed = await call<{ items: Array<{ id: string; folio: string }> }>(originFoliosGet, almacen, {
      query: "originType=field_service&limit=100",
    });
    expect(listed.status).toBe(200);
    expect(listed.body.items.some((item) => item.folio === order.folio)).toBe(true);
    expect((await call(ordersGet, almacen)).status).toBe(403);
    expect((await call(originFoliosGet, tecnico, { query: "originType=field_service" })).status).toBe(403);
  });

  it("aviso trimestral: cuenta desde la primera carga y luego desde cada revisión", async () => {
    const review = async () => (await call<DaysReview>(reviewGet, adminB)).body;
    const mark = () => call<DaysReview>(reviewPost, adminB, { method: "POST", branchId: null, body: {} });
    expect(await review()).toMatchObject({ due: false, countedFrom: null, items: [] });
    expect((await mark()).status).toBe(409);

    const partyId = await createParty(adminB);
    const load = await createLoad(partyId, "6", dateOf(40), adminB);
    const empty = await createParty(adminB);
    await call(loadsPost, adminB, { body: { partyId: empty, days: "1", expiresOn: dateOf(5) } });
    expect(await review()).toMatchObject({ due: false, items: [] });

    const age = (table: "service_day_loads" | "service_day_reviews", column: string, offset: string) =>
      backdate((tx) => tx`
        update ${tx(table)} set ${tx(column)} = now() - interval '3 months' + ${offset}::interval
        where tenant_id = ${adminB.tenantId}::uuid and ${tx(column)} is not null
      `);
    await age("service_day_loads", "confirmed_at", "4 days");
    expect((await review()).due).toBe(false);
    await age("service_day_loads", "confirmed_at", "-1 day");
    const due = await review();
    expect(due.due).toBe(true);
    // Solo terceros con carga confirmada, con su saldo y su próximo vencimiento.
    expect(due.items).toMatchObject([{ partyId, available: "6", nextExpiry: load.expiresOn }]);

    for (const session of [captura, tecnico, lectura]) {
      expect((await call(reviewGet, session)).status).toBe(403);
      expect((await call(reviewPost, session, { method: "POST", body: {} })).status).toBe(403);
    }
    const marks = await Promise.all([mark(), mark()]);
    expect(marks.map((item) => item.status).sort()).toEqual([200, 409]);
    expect(await review()).toMatchObject({ due: false, items: [] });
    await age("service_day_reviews", "reviewed_at", "4 days");
    expect((await review()).due).toBe(false);
    await age("service_day_reviews", "reviewed_at", "-1 day");
    expect((await review()).due).toBe(true);
    // Consultar y revisar no movió días ni creó órdenes.
    expect((await partyDays(partyId, adminB)).available).toBe("6");
    expect((await call<Page<OrderItem>>(ordersGet, adminB)).body.items).toEqual([]);
  });

  it("aislamiento: sin permiso, otra empresa, pestaña ajena y sucursal no asignada", async () => {
    const { order, partyId, load } = await scenario("3");
    const report = (await draftReport(order.id)).body;
    const operation = () => ({ clientOperationId: uuidv7() });
    const reason = () => ({ ...operation(), reason: "No" });
    const loadBody = { partyId, days: "1", expiresOn: dateOf(3) };
    const range = `from=${dateOf()}&to=${dateOf()}`;
    // Un renglón por permiso de SPEC §3.3.
    const actions: Array<[string, Handler, CallOptions]> = [
      ["orders.read", orderGet, { id: order.id }],
      ["orders.read_all", ordersGet, {}],
      ["orders.draft", ordersPost, { body: orderBody(partyId) }],
      ["orders.draft", orderPatch, { method: "PATCH", id: order.id, body: orderBody(partyId) }],
      ["orders.confirm", orderConfirmPost, { id: order.id, body: operation() }],
      ["orders.discard", orderDiscardPost, { id: order.id, body: operation() }],
      ["orders.void", orderVoidPost, { id: order.id, body: reason() }],
      ["orders.assign", technicianPut, { method: "PUT", id: order.id, body: { userId: tecnico.userId } }],
      ["reports.read", reportGet, { id: report.id }],
      ["reports.read", orderReportsGet, { id: order.id }],
      ["reports.draft", reportsPost, { id: order.id, body: reportBody() }],
      ["reports.draft", reportPatch, { method: "PATCH", id: report.id, body: reportBody() }],
      ["reports.confirm", reportConfirmPost, { id: report.id, body: operation() }],
      ["reports.discard", reportDiscardPost, { id: report.id, body: operation() }],
      ["reports.void", reportVoidPost, { id: report.id, body: reason() }],
      ["days.read", daysGet, {}],
      ["days.read", partyDaysGet, { id: partyId }],
      ["days.read", loadGet, { id: load.id }],
      ["days.draft", loadsPost, { body: loadBody }],
      ["days.draft", loadPatch, { method: "PATCH", id: load.id, body: loadBody }],
      ["days.confirm", loadConfirmPost, { id: load.id, body: operation() }],
      ["days.discard", loadDiscardPost, { id: load.id, body: operation() }],
      ["days.void", loadVoidPost, { id: load.id, body: reason() }],
      ["days.review", reviewGet, {}],
      ["days.review", reviewPost, { method: "POST", body: {} }],
      ["reconciliation.read", reconciliationGet, { query: range }],
    ];
    expect(new Set(actions.map(([name]) => `field_service.${name}`))).toEqual(
      new Set(FIELD_SERVICE_PERMISSIONS),
    );
    for (const [name, handler, options] of actions) {
      // El rol Almacén no tiene ninguno de los 19 permisos.
      expect([name, (await call(handler, almacen, options)).status]).toEqual([name, 403]);
      // Pestaña cuya ruta declara otra empresa.
      expect([name, (await call(handler, admin, { ...options, tenantId: adminB.tenantId })).status]).toEqual([
        name,
        403,
      ]);
      // Administración de otra empresa, con el módulo activo y todos los permisos.
      const foreign = await call(handler, adminB, { ...options, branchId: undefined });
      if (options.id || "partyId" in ((options.body ?? {}) as Json)) {
        expect([name, foreign.status]).toEqual([name, 404]);
      }
    }
    const foreignList = await call<Page<OrderItem>>(ordersGet, adminB);
    expect(foreignList.body.items.some((item) => item.id === order.id)).toBe(false);
    expect((await call<ReportRecord>(reportGet, tecnico, { id: report.id })).body.status).toBe("borrador");

    // Sucursal no asignada: ni se ve la orden ni se opera con esa cabecera.
    const inNorth = await createOrder(partyId, { technician: null, confirm: false, branchId: north });
    expect((await call(orderGet, lectura, { id: inNorth.id })).status).toBe(404);
    const visible = await call<Page<OrderItem>>(ordersGet, captura, { query: "limit=100" });
    expect(visible.body.items.every((item) => item.branchId === admin.branchId)).toBe(true);
    expect((await act(reportConfirmPost, report.id, {}, tecnico, north)).status).toBe(403);
    expect((await act(reportConfirmPost, report.id, {}, tecnico, null)).status).toBe(400);
    expect((await call(orderPatch, captura, { method: "PATCH", id: inNorth.id, body: orderBody(partyId) })).status).toBe(404);

    await asApp(adminB, async (tx) => {
      for (const table of TABLES) {
        const rows = await tx<{ tenant_id: string }[]>`select tenant_id from ${tx(table)}`;
        expect(rows.every((row) => row.tenant_id === adminB.tenantId)).toBe(true);
      }
      const seen = await tx`select id from service_orders where id = ${order.id}::uuid`;
      expect(seen).toHaveLength(0);
    });
    for (const table of TABLES) {
      expect(await sqlApp`select 1 from ${sqlApp(table)}`).toHaveLength(0);
    }
  });

  it("idempotencia: el reintento no repite folio ni día, y otro contenido o usuario es conflicto", async () => {
    const { order, partyId, load } = await scenario("3");
    const report = (await draftReport(order.id)).body;
    const key = { clientOperationId: uuidv7() };
    const first = await act<ReportRecord>(reportConfirmPost, report.id, key, tecnico);
    const retry = await act<ReportRecord>(reportConfirmPost, report.id, key, tecnico);
    expect([first.status, retry.status]).toEqual([200, 200]);
    expect(retry.body.folio).toBe(first.body.folio);
    expect((await partyDays(partyId)).available).toBe("2");

    const other = (await draftReport(order.id)).body;
    const different = await act(reportConfirmPost, other.id, key, tecnico);
    expect([different.status, different.body.error?.code]).toEqual([409, "idempotency_conflict"]);
    const foreign = await act(reportVoidPost, report.id, { ...key, reason: "No" });
    expect([foreign.status, foreign.body.error?.code]).toEqual([409, "idempotency_conflict"]);
    expect(foreign.body.folio).toBeUndefined();

    const twice = async (handler: Handler, id: string, body: Json, session = admin) => {
      const operation = { clientOperationId: uuidv7(), ...body };
      const replies = [
        await act(handler, id, operation, session),
        await act(handler, id, operation, session),
      ];
      expect(replies.map((reply) => reply.status)).toEqual([200, 200]);
      expect(replies[1]?.body.folio).toBe(replies[0]?.body.folio);
    };
    await twice(reportDiscardPost, other.id, {}, tecnico);
    await twice(reportVoidPost, report.id, { reason: "Error" });
    // La devolución tampoco se repite.
    expect((await partyDays(partyId)).available).toBe("3");
    await twice(orderVoidPost, order.id, { reason: "Baja" });
    await twice(loadVoidPost, load.id, { reason: "Baja" });
    const draft = await createOrder(partyId, { confirm: false });
    await twice(orderConfirmPost, draft.id, {});
    const unused = await createOrder(partyId, { confirm: false });
    await twice(orderDiscardPost, unused.id, {});
    const newLoad = await call<DayLoadRecord>(loadsPost, admin, {
      body: { partyId, days: "1", expiresOn: dateOf(9) },
    });
    await twice(loadConfirmPost, newLoad.body.id, {});
    expect((await partyDays(partyId)).available).toBe("1");
    const discarded = await call<DayLoadRecord>(loadsPost, admin, {
      body: { partyId, days: "1", expiresOn: dateOf(9) },
    });
    await twice(loadDiscardPost, discarded.body.id, {});
  });

  it("en curso responde 409 con Retry-After, y los bloqueos van de orden a días y a serie", async () => {
    const { order, load, partyId } = await scenario("2");
    const report = (await draftReport(order.id)).body;
    const key = { clientOperationId: uuidv7() };
    let running: ReturnType<typeof act> | undefined;
    await sqlMigrator.begin(async (tx) => {
      await tx`select 1 from service_day_balances where load_id = ${load.id}::uuid for update`;
      running = act(reportConfirmPost, report.id, key, tecnico);
      await waitForLock("from service_day_balances");
      const again = await act(reportConfirmPost, report.id, key, tecnico);
      expect([again.status, again.body.error?.code]).toEqual([409, "idempotency_in_progress"]);
      expect(again.headers.get("Retry-After")).toBe("1");
      // Espera los días con la orden ya tomada y la serie todavía libre.
      const series = await tx`
        select id from folio_series
        where tenant_id = ${admin.tenantId}::uuid and document_type = 'field_service_report'
        for update nowait
      `;
      expect(series).toHaveLength(1);
      await expect(
        tx.savepoint((inner) => inner`select id from service_orders where id = ${order.id}::uuid for update nowait`),
      ).rejects.toThrow(/could not obtain lock/);
    });
    expect((await running)?.status).toBe(200);

    // Con la orden tomada por otro, la confirmación espera sin haber bloqueado los días.
    const second = (await draftReport(order.id)).body;
    await sqlMigrator.begin(async (tx) => {
      await tx`select 1 from service_orders where id = ${order.id}::uuid for update`;
      running = act(reportConfirmPost, second.id, {}, tecnico);
      await waitForLock("select id from service_orders");
      const balance = await tx`
        select load_id from service_day_balances where load_id = ${load.id}::uuid for update nowait
      `;
      expect(balance).toHaveLength(1);
    });
    expect((await running)?.status).toBe(200);
    expect((await partyDays(partyId)).available).toBe("0");
  });

  it("dos confirmaciones simultáneas con un solo día: una termina y el saldo queda en cero", async () => {
    for (let round = 0; round < 3; round += 1) {
      const { order, partyId } = await scenario("1");
      const otherOrder = await createOrder(partyId, { technician: tecnico2 });
      const [mine, theirs] = await Promise.all([
        draftReport(order.id),
        draftReport(otherOrder.id, {}, tecnico2),
      ]);
      const results = await Promise.all([
        act(reportConfirmPost, mine.body.id, {}, tecnico),
        act(reportConfirmPost, theirs.body.id, {}, tecnico2),
      ]);
      expect(results.map((item) => item.status).sort()).toEqual([200, 409]);
      expect(results.find((item) => item.status === 409)?.body.error?.message).toBe(NO_DAYS);
      const days = await partyDays(partyId);
      expect(days.available).toBe("0");
      expect(days.ledger.items.filter((entry) => entry.entryType === "consumo")).toHaveLength(1);
    }
  });

  it("confirmaciones simultáneas de órdenes y de reportes no repiten folio", async () => {
    const { order, partyId } = await scenario("4");
    const drafts = await Promise.all(
      Array.from({ length: 4 }, () => createOrder(partyId, { confirm: false })),
    );
    const orders = await Promise.all(drafts.map((item) => act(orderConfirmPost, item.id)));
    expect(orders.map((item) => item.status)).toEqual([200, 200, 200, 200]);
    expect(new Set(orders.map((item) => item.body.folio)).size).toBe(4);

    const pending = await Promise.all(Array.from({ length: 4 }, () => draftReport(order.id)));
    const reports = await Promise.all(
      pending.map((item) => act(reportConfirmPost, item.body.id, {}, tecnico)),
    );
    expect(reports.map((item) => item.status)).toEqual([200, 200, 200, 200]);
    expect(new Set(reports.map((item) => item.body.folio)).size).toBe(4);
    expect((await partyDays(partyId)).available).toBe("0");
  });

  it("confirmar un reporte y anular su orden a la vez: solo una de las dos termina", async () => {
    for (let round = 0; round < 4; round += 1) {
      const { order, partyId } = await scenario("1");
      const report = (await draftReport(order.id)).body;
      const confirm = () => act(reportConfirmPost, report.id, {}, tecnico);
      const cancel = () => act(orderVoidPost, order.id, { reason: "Baja" });
      const [first, second] = await Promise.all(round % 2 === 0 ? [confirm(), cancel()] : [cancel(), confirm()]);
      const [confirmed, voided] = round % 2 === 0 ? [first, second] : [second, first];
      expect([confirmed?.status, voided?.status].sort()).toEqual([200, 409]);
      const finalOrder = (await call<OrderRecord>(orderGet, admin, { id: order.id })).body;
      const finalReport = (await call<ReportRecord>(reportGet, admin, { id: report.id })).body;
      const done = confirmed?.status === 200;
      expect([finalOrder.status, finalReport.status]).toEqual(
        done ? ["confirmado", "confirmado"] : ["anulado", "borrador"],
      );
      expect((await partyDays(partyId)).available).toBe(done ? "0" : "1");
    }
  });
});
