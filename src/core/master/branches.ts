import { sql } from "drizzle-orm";
import { AuditService } from "../audit/record.ts";
import type { TenantContext, TenantTx } from "../db/tx.ts";
import { isUniqueViolation } from "../db/unique.ts";
import { AppError } from "../http/errors.ts";
import { pageOf } from "../http/pagination.ts";
import { uuidv7 } from "../ids.ts";

export type BranchListItem = {
  id: string;
  code: string;
  name: string;
  status: string;
};

export type BranchRecord = BranchListItem & { userIds: string[] };

type BranchRow = {
  id: string;
  code: string;
  name: string;
  status: string;
};

function mapBranch(row: BranchRow): BranchListItem {
  return { id: row.id, code: row.code, name: row.name, status: row.status };
}

async function userIdsOf(tx: TenantTx, context: TenantContext, branchId: string): Promise<string[]> {
  const rows = await tx.execute<{ user_id: string }>(sql`
    select user_id from user_branches
    where tenant_id = ${context.tenantId}::uuid and branch_id = ${branchId}::uuid
    order by user_id
  `);
  return rows.map((row) => row.user_id);
}

export async function listBranches(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: BranchListItem[]; next_cursor: string | null }> {
  const rows = input.cursor
    ? await tx.execute<BranchRow>(sql`
        select id, code, name, status from branches
        where tenant_id = ${context.tenantId}::uuid and id > ${input.cursor}::uuid
        order by id
        limit ${input.limit + 1}
      `)
    : await tx.execute<BranchRow>(sql`
        select id, code, name, status from branches
        where tenant_id = ${context.tenantId}::uuid
        order by id
        limit ${input.limit + 1}
      `);
  return pageOf(rows.map(mapBranch), input.limit);
}

export async function getBranch(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<BranchRecord> {
  const rows = await tx.execute<BranchRow>(sql`
    select id, code, name, status from branches
    where id = ${id}::uuid and tenant_id = ${context.tenantId}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "La sucursal no existe.");
  }
  return { ...mapBranch(row), userIds: await userIdsOf(tx, context, id) };
}

export async function createBranch(
  tx: TenantTx,
  context: TenantContext,
  input: { code: string; name: string },
): Promise<BranchRecord> {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  if (!/^[A-Z0-9]+$/.test(code)) {
    throw new AppError(400, "bad_request", "El código de la sucursal no es válido.");
  }
  if (!name) {
    throw new AppError(400, "bad_request", "El nombre de la sucursal es obligatorio.");
  }
  const id = uuidv7();
  try {
    await tx.execute(sql`
      insert into branches (id, tenant_id, code, name, status, created_by, created_at, updated_by, updated_at)
      values (
        ${id}::uuid, ${context.tenantId}::uuid, ${code}, ${name}, 'activa',
        ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
      )
    `);
  } catch (error) {
    if (isUniqueViolation(error, "branches_tenant_code_uidx")) {
      throw new AppError(409, "conflict", "Ya existe una sucursal con ese código.");
    }
    throw error;
  }
  await AuditService.record(tx, context, {
    action: "branch.created",
    entity: "branch",
    entityId: id,
    metadata: { code, name },
  });
  return getBranch(tx, context, id);
}

export async function updateBranch(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: { name?: string; status?: string },
): Promise<BranchRecord> {
  const current = await getBranch(tx, context, id);
  const name = input.name !== undefined ? input.name.trim() : current.name;
  const status = input.status ?? current.status;
  if (!name) {
    throw new AppError(400, "bad_request", "El nombre de la sucursal es obligatorio.");
  }
  if (status !== "activa" && status !== "inactiva") {
    throw new AppError(400, "bad_request", "El estado de la sucursal no es válido.");
  }
  await tx.execute(sql`
    update branches
    set name = ${name},
        status = ${status},
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where id = ${id}::uuid and tenant_id = ${context.tenantId}::uuid
  `);
  await AuditService.record(tx, context, {
    action: status !== current.status ? "branch.status_changed" : "branch.updated",
    entity: "branch",
    entityId: id,
    metadata: { name, status },
  });
  return getBranch(tx, context, id);
}

export async function assignBranchUsers(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  userIds: string[],
): Promise<{ userIds: string[] }> {
  await getBranch(tx, context, id);
  const uniqueIds = [...new Set(userIds)];
  for (const userId of uniqueIds) {
    const users = await tx.execute<{ id: string }>(sql`
      select id from users
      where id = ${userId}::uuid and tenant_id = ${context.tenantId}::uuid
    `);
    if (!users[0]) {
      throw new AppError(400, "bad_request", "Una de las cuentas no pertenece a esta empresa.");
    }
  }
  await tx.execute(sql`
    delete from user_branches
    where tenant_id = ${context.tenantId}::uuid and branch_id = ${id}::uuid
  `);
  for (const userId of uniqueIds) {
    await tx.execute(sql`
      insert into user_branches (tenant_id, user_id, branch_id, created_by, created_at)
      values (${context.tenantId}::uuid, ${userId}::uuid, ${id}::uuid, ${context.userId}::uuid, now())
    `);
  }
  await AuditService.record(tx, context, {
    action: "branch.users_assigned",
    entity: "branch",
    entityId: id,
    metadata: { userIds: uniqueIds },
  });
  return { userIds: uniqueIds };
}
