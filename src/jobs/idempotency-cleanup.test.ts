import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTenantWithAdmin } from "../core/bootstrap/create-tenant.ts";
import { closeDb } from "../core/db/client.ts";
import { closeValkey } from "../core/auth/valkey.ts";
import { uuidv7 } from "../core/ids.ts";
import { appSql, migratorSql } from "../core/test/db.ts";
import { testRfc } from "../core/test/rfc.ts";
import { jobsSql } from "./client.ts";
import { cleanupIdempotencyKeys } from "./idempotency-cleanup.ts";

const PAYLOAD_HASH = "a".repeat(64);

function rfcOf(prefix: string): string {
  return testRfc(prefix);
}

describe("limpieza de llaves de idempotencia", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  const sqlJobs = jobsSql();
  let tenantId = "";
  let userId = "";
  let completedOld = "";
  let inProgressExpired = "";
  let completedRecent = "";
  let inProgressLive = "";
  let auditCountBefore = 0;
  let tenantCountBefore = 0;
  let userCountBefore = 0;
  let folioCountBefore = 0;

  beforeAll(async () => {
    const created = await createTenantWithAdmin({
      rfc: rfcOf("JCL"),
      legalName: "Empresa Limpieza",
      adminLogin: "adminjcl",
      adminName: "Admin Limpieza",
    });
    tenantId = created.tenantId;
    userId = created.adminUserId;
    completedOld = uuidv7();
    inProgressExpired = uuidv7();
    completedRecent = uuidv7();
    inProgressLive = uuidv7();

    await sqlMigrator`
      insert into idempotency_keys (
        tenant_id, user_id, client_operation_id, payload_hash, status,
        attempt_id, lease_until, response, created_at, completed_at
      ) values
      (
        ${tenantId}::uuid, ${userId}::uuid, ${completedOld}::uuid, ${PAYLOAD_HASH},
        'completed', ${uuidv7()}::uuid, now() - interval '40 days',
        '{"ok":true}'::jsonb, now() - interval '40 days', now() - interval '31 days'
      ),
      (
        ${tenantId}::uuid, ${userId}::uuid, ${inProgressExpired}::uuid, ${PAYLOAD_HASH},
        'in_progress', ${uuidv7()}::uuid, now() - interval '2 days',
        null, now() - interval '2 days', null
      ),
      (
        ${tenantId}::uuid, ${userId}::uuid, ${completedRecent}::uuid, ${PAYLOAD_HASH},
        'completed', ${uuidv7()}::uuid, now() + interval '30 seconds',
        '{"ok":true}'::jsonb, now(), now()
      ),
      (
        ${tenantId}::uuid, ${userId}::uuid, ${inProgressLive}::uuid, ${PAYLOAD_HASH},
        'in_progress', ${uuidv7()}::uuid, now() + interval '30 seconds',
        null, now(), null
      )
    `;

    const audits = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from audit_logs
    `;
    const tenants = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from tenants
    `;
    const users = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from users
    `;
    const folios = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from folio_series
    `;
    auditCountBefore = Number(audits[0]?.count ?? "0");
    tenantCountBefore = Number(tenants[0]?.count ?? "0");
    userCountBefore = Number(users[0]?.count ?? "0");
    folioCountBefore = Number(folios[0]?.count ?? "0");
  });

  afterAll(async () => {
    await sqlApp.end({ timeout: 5 });
    await sqlMigrator.end({ timeout: 5 });
    await sqlJobs.end({ timeout: 5 });
    await closeDb();
    await closeValkey();
  });

  it("erp_jobs no es dueño, no es superuser y sí tiene BYPASSRLS", async () => {
    const role = await sqlJobs<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean }[]>`
      select current_user, rolsuper, rolbypassrls
      from pg_roles
      where rolname = current_user
    `;
    expect(role[0]?.current_user).toBe("erp_jobs");
    expect(role[0]?.rolsuper).toBe(false);
    expect(role[0]?.rolbypassrls).toBe(true);

    const owned = await sqlJobs<{ count: string }[]>`
      select count(*)::text as count
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind = 'r'
        and pg_get_userbyid(c.relowner) = current_user
    `;
    expect(owned[0]?.count).toBe("0");
  });

  it("erp_app sigue sin poder DELETE sobre idempotency_keys", async () => {
    await expect(sqlApp`delete from idempotency_keys`).rejects.toThrow();
  });

  it("borra completed vencida e in_progress vencida, y conserva las vigentes y la bitácora", async () => {
    await cleanupIdempotencyKeys(sqlJobs);

    const remaining = await sqlMigrator<{ client_operation_id: string; status: string }[]>`
      select client_operation_id, status
      from idempotency_keys
      where tenant_id = ${tenantId}::uuid
        and client_operation_id in (
          ${completedOld}::uuid,
          ${inProgressExpired}::uuid,
          ${completedRecent}::uuid,
          ${inProgressLive}::uuid
        )
    `;
    const remainingIds = remaining.map((row) => row.client_operation_id);
    expect(remainingIds).not.toContain(completedOld);
    expect(remainingIds).not.toContain(inProgressExpired);
    expect(remainingIds).toContain(completedRecent);
    expect(remainingIds).toContain(inProgressLive);

    const audits = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from audit_logs
    `;
    const tenants = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from tenants
    `;
    const users = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from users
    `;
    const folios = await sqlMigrator<{ count: string }[]>`
      select count(*)::text as count from folio_series
    `;
    expect(Number(audits[0]?.count ?? "0")).toBe(auditCountBefore);
    expect(Number(tenants[0]?.count ?? "0")).toBe(tenantCountBefore);
    expect(Number(users[0]?.count ?? "0")).toBe(userCountBefore);
    expect(Number(folios[0]?.count ?? "0")).toBe(folioCountBefore);
  });

  it("erp_jobs no puede DELETE sobre bitácora, folios, cuentas ni empresas", async () => {
    await expect(sqlJobs`delete from audit_logs`).rejects.toThrow();
    await expect(sqlJobs`delete from folio_series`).rejects.toThrow();
    await expect(sqlJobs`delete from users`).rejects.toThrow();
    await expect(sqlJobs`delete from tenants`).rejects.toThrow();
  });
});
