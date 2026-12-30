import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTenantWithAdmin } from "../bootstrap/create-tenant.ts";
import { closeDb } from "../db/client.ts";
import { closeValkey } from "../auth/valkey.ts";
import { appSql, migratorSql, superSql } from "./db.ts";
import { testRfc } from "./rfc.ts";

function rfcOf(prefix: string): string {
  return testRfc(prefix);
}

describe("RLS y privilegios", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  const sqlSuper = superSql();
  let tenantA = "";
  let tenantB = "";
  let userA = "";
  let userB = "";

  beforeAll(async () => {
    const a = await createTenantWithAdmin({
      rfc: rfcOf("AAA"),
      legalName: "Empresa A",
      adminLogin: "admina",
      adminName: "Admin A",
    });
    const b = await createTenantWithAdmin({
      rfc: rfcOf("BBB"),
      legalName: "Empresa B",
      adminLogin: "adminb",
      adminName: "Admin B",
    });
    tenantA = a.tenantId;
    tenantB = b.tenantId;
    userA = a.adminUserId;
    userB = b.adminUserId;
  });

  afterAll(async () => {
    await sqlApp.end({ timeout: 5 });
    await sqlMigrator.end({ timeout: 5 });
    await sqlSuper.end({ timeout: 5 });
    await closeDb();
    await closeValkey();
  });

  it("el rol de aplicación no es superuser, no tiene BYPASSRLS y no es dueño", async () => {
    const role = await sqlApp<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
      select rolsuper, rolbypassrls from pg_roles where rolname = current_user
    `;
    expect(role[0]?.rolsuper).toBe(false);
    expect(role[0]?.rolbypassrls).toBe(false);

    const owned = await sqlApp<{ count: string }[]>`
      select count(*)::text as count
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind = 'r'
        and pg_get_userbyid(c.relowner) = current_user
    `;
    expect(owned[0]?.count).toBe("0");
  });

  it("FORCE ROW LEVEL SECURITY está activo en las tablas de empresa", async () => {
    const rows = await sqlApp<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }[]>`
      select c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind = 'r'
        and c.relname in (
          'tenants','branches','users','user_credentials','roles','permissions',
          'role_permissions','user_roles','user_branches','tenant_modules',
          'tenant_settings','audit_logs','platform_audit_logs',
          'folio_series','idempotency_keys','parties',
          'catalog_items','catalog_units','catalog_classifications','import_files',
          'warehouses','user_warehouses','movement_reasons','inventory_lots',
          'inventory_movements','inventory_movement_lines','inventory_balances','inventory_kardex',
          'service_orders','service_order_lines','service_order_assignments',
          'service_reports','service_report_lines','service_day_loads',
          'service_day_balances','service_day_ledger','service_day_reviews',
          'repair_orders','repair_reports','repair_report_lines','repair_deliveries',
          'manufacturing_orders','manufacturing_order_lines',
          'manufacturing_reports','manufacturing_report_lines'
        )
    `;
    expect(rows.length).toBe(45);
    for (const row of rows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }
  });

  it("Empresa A no lee filas de Empresa B aunque omita tenant_id", async () => {
    await sqlApp.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${userA}, true)`;
      await tx`select set_config('app.tenant_id', ${tenantA}, true)`;
      const users = await tx<{ id: string; tenant_id: string }[]>`select id, tenant_id from users`;
      expect(users.every((row) => row.tenant_id === tenantA)).toBe(true);
      expect(users.some((row) => row.id === userB)).toBe(false);
      const tenants = await tx<{ id: string }[]>`select id from tenants`;
      expect(tenants.map((row) => row.id)).toEqual([tenantA]);
    });
  });

  it("sin contexto no hay filas de empresa", async () => {
    const users = await sqlApp<{ id: string }[]>`select id from users`;
    expect(users).toHaveLength(0);
  });

  it("erp_app no puede SELECT user_credentials ni platform_audit_logs", async () => {
    await expect(sqlApp`select password_hash from user_credentials`).rejects.toThrow();
    await expect(sqlApp`select id from platform_audit_logs`).rejects.toThrow();
  });

  it("users no tiene columna de hash", async () => {
    const columns = await sqlApp<{ column_name: string }[]>`
      select column_name from information_schema.columns
      where table_name = 'users'
    `;
    expect(columns.map((row) => row.column_name)).not.toContain("password_hash");
  });

  it("erp_app no puede DELETE sobre idempotency_keys", async () => {
    await expect(sqlApp`delete from idempotency_keys`).rejects.toThrow();
  });

  it("erp_app no puede UPDATE, DELETE ni TRUNCATE bitácoras", async () => {
    await expect(sqlApp`update audit_logs set action = 'x'`).rejects.toThrow();
    await expect(sqlApp`delete from audit_logs`).rejects.toThrow();
    await expect(sqlApp`truncate audit_logs`).rejects.toThrow();
    await expect(sqlApp`update platform_audit_logs set action = 'x'`).rejects.toThrow();
    await expect(sqlApp`delete from platform_audit_logs`).rejects.toThrow();
    await expect(sqlApp`truncate platform_audit_logs`).rejects.toThrow();
  });

  it("PUBLIC no ejecuta las funciones de credenciales", async () => {
    const rows = await sqlSuper<{ proname: string; allowed: boolean }[]>`
      select p.proname, has_function_privilege('public', p.oid, 'execute') as allowed
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in (
          'auth_login_lookup',
          'auth_get_own_credential_hash',
          'auth_insert_credential',
          'auth_reset_credential',
          'auth_change_own_password',
          'platform_audit_insert'
        )
    `;
    expect(rows.length).toBe(6);
    for (const row of rows) {
      expect(row.allowed).toBe(false);
    }
  });

  it("las funciones de credenciales fallan cerrado sin contexto y rechazan otra empresa", async () => {
    let missingContext = false;
    try {
      await sqlApp`select auth_get_own_credential_hash()`;
    } catch {
      missingContext = true;
    }
    expect(missingContext).toBe(true);

    let rejectedOtherTenant = false;
    try {
      await sqlApp.begin(async (tx) => {
        await tx`select set_config('app.user_id', ${userA}, true)`;
        await tx`select set_config('app.tenant_id', ${tenantA}, true)`;
        await tx`select auth_reset_credential(${userB}::uuid, 'x', now())`;
      });
    } catch {
      rejectedOtherTenant = true;
    }
    expect(rejectedOtherTenant).toBe(true);

    let rejectedInsertOtherTenant = false;
    try {
      await sqlApp.begin(async (tx) => {
        await tx`select set_config('app.user_id', ${userA}, true)`;
        await tx`select set_config('app.tenant_id', ${tenantA}, true)`;
        await tx`select auth_insert_credential(${userB}::uuid, 'x', now())`;
      });
    } catch {
      rejectedInsertOtherTenant = true;
    }
    expect(rejectedInsertOtherTenant).toBe(true);

    let missingUserContext = false;
    try {
      await sqlApp.begin(async (tx) => {
        await tx`select set_config('app.tenant_id', ${tenantA}, true)`;
        await tx`select auth_get_own_credential_hash()`;
      });
    } catch {
      missingUserContext = true;
    }
    expect(missingUserContext).toBe(true);

    let missingTenantContext = false;
    try {
      await sqlApp.begin(async (tx) => {
        await tx`select set_config('app.user_id', ${userA}, true)`;
        await tx`select auth_change_own_password('hash-ajeno')`;
      });
    } catch {
      missingTenantContext = true;
    }
    expect(missingTenantContext).toBe(true);

    const hashBBefore = await sqlMigrator<{ password_hash: string }[]>`
      select password_hash from user_credentials where user_id = ${userB}::uuid
    `;
    const hashABefore = await sqlMigrator<{ password_hash: string }[]>`
      select password_hash from user_credentials where user_id = ${userA}::uuid
    `;

    await sqlApp.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${userA}, true)`;
      await tx`select set_config('app.tenant_id', ${tenantA}, true)`;
      const hash = await tx<{ auth_get_own_credential_hash: string }[]>`
        select auth_get_own_credential_hash()
      `;
      expect(hash[0]?.auth_get_own_credential_hash).toBe(hashABefore[0]?.password_hash);
      expect(hash[0]?.auth_get_own_credential_hash).not.toBe(hashBBefore[0]?.password_hash);
      await tx`select auth_change_own_password('hash-propio-de-a')`;
    });

    const hashAAfter = await sqlMigrator<{ password_hash: string }[]>`
      select password_hash from user_credentials where user_id = ${userA}::uuid
    `;
    const hashBAfter = await sqlMigrator<{ password_hash: string }[]>`
      select password_hash from user_credentials where user_id = ${userB}::uuid
    `;
    expect(hashAAfter[0]?.password_hash).toBe("hash-propio-de-a");
    expect(hashBAfter[0]?.password_hash).toBe(hashBBefore[0]?.password_hash);
    expect(tenantB).toBeTruthy();
  });
});
