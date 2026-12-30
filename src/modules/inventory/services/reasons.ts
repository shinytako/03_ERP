import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { uuidv7 } from "@/core/ids";
import { INVENTORY_SEED_REASONS } from "../manifest";
import { requireInventoryActive } from "./access";

export type ReasonRecord = {
  id: string;
  code: string;
  name: string;
  isSeed: boolean;
  linkedModuleKey: string | null;
  status: string;
};

type ReasonRow = {
  id: string;
  code: string;
  name: string;
  is_seed: boolean;
  linked_module_key: string | null;
  status: string;
};

function mapReason(row: ReasonRow): ReasonRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    isSeed: row.is_seed,
    linkedModuleKey: row.linked_module_key,
    status: row.status,
  };
}

function requireName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new AppError(400, "bad_request", "El nombre de la razón es obligatorio.");
  }
  return trimmed;
}

async function loadReason(tx: TenantTx, context: TenantContext, id: string): Promise<ReasonRow> {
  const rows = await tx.execute<ReasonRow>(sql`
    select id, code, name, is_seed, linked_module_key, status
    from movement_reasons
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "La razón de movimiento no existe.");
  }
  return row;
}

async function insertReason(
  tx: TenantTx,
  context: TenantContext,
  input: { code: string; name: string; isSeed: boolean },
): Promise<string> {
  const id = uuidv7();
  await tx.execute(sql`
    insert into movement_reasons (
      id, tenant_id, code, name, is_seed, linked_module_key, status,
      created_by, created_at, updated_by, updated_at
    ) values (
      ${id}::uuid, ${context.tenantId}::uuid, ${input.code}, ${input.name}, ${input.isSeed}, null,
      'activa', ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  await AuditService.record(tx, context, {
    action: "movement_reason.created",
    entity: "movement_reason",
    entityId: id,
    metadata: { code: input.code, name: input.name, seed: input.isSeed },
  });
  return id;
}

/** Primera activación: siembra 0001 a 0004. Reactivar no las duplica. */
export async function seedMovementReasons(tx: TenantTx, context: TenantContext): Promise<void> {
  await requireInventoryActive(tx, context);
  for (const seed of INVENTORY_SEED_REASONS) {
    const existing = await tx.execute<{ id: string }>(sql`
      select id from movement_reasons
      where tenant_id = ${context.tenantId}::uuid and code = ${seed.code}
    `);
    if (!existing[0]) {
      await insertReason(tx, context, { ...seed, isSeed: true });
    }
  }
}

export async function requireActiveReason(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<void> {
  const reason = await loadReason(tx, context, id);
  if (reason.status !== "activa") {
    throw new AppError(409, "conflict", "La razón de movimiento no está activa.");
  }
}

export async function listReasons(
  tx: TenantTx,
  context: TenantContext,
): Promise<{ items: ReasonRecord[] }> {
  await requireInventoryActive(tx, context);
  const rows = await tx.execute<ReasonRow>(sql`
    select id, code, name, is_seed, linked_module_key, status
    from movement_reasons
    where tenant_id = ${context.tenantId}::uuid
    order by code
  `);
  return { items: rows.map(mapReason) };
}

export async function createReason(
  tx: TenantTx,
  context: TenantContext,
  input: { name: string },
): Promise<ReasonRecord> {
  await requireInventoryActive(tx, context);
  const name = requireName(input.name);
  // Dos altas simultáneas no toman el mismo código.
  await tx.execute(sql`
    select pg_advisory_xact_lock(hashtextextended(${`inventory.reasons:${context.tenantId}`}, 0))
  `);
  const next = await tx.execute<{ code: string }>(sql`
    select lpad((coalesce(max(code::integer), 0) + 1)::text, 4, '0') as code
    from movement_reasons
    where tenant_id = ${context.tenantId}::uuid
      and code <> '9999'
  `);
  const code = next[0]?.code ?? "0001";
  const taken = await tx.execute<{ id: string }>(sql`
    select id from movement_reasons
    where tenant_id = ${context.tenantId}::uuid and code = ${code}
  `);
  if (taken[0]) {
    throw new AppError(409, "conflict", "Ya no hay códigos de razón disponibles.");
  }
  const id = await insertReason(tx, context, { code, name, isSeed: false });
  return mapReason(await loadReason(tx, context, id));
}

export async function updateReason(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: { name?: string; status?: string },
): Promise<ReasonRecord> {
  await requireInventoryActive(tx, context);
  const current = await loadReason(tx, context, id);
  const name = input.name === undefined ? current.name : requireName(input.name);
  const status = input.status ?? current.status;
  if (status !== "activa" && status !== "inactiva") {
    throw new AppError(400, "bad_request", "El estado de la razón no es válido.");
  }
  if (status !== current.status) {
    if (current.is_seed) {
      throw new AppError(409, "conflict", "Una razón semilla no se inactiva.");
    }
    if (status === "activa") {
      // SPEC-ALMACEN §3.3 y §3.7 solo prevén alta, edición de nombre e inactivación.
      throw new AppError(409, "conflict", "Una razón inactiva no se reactiva.");
    }
  }
  await tx.execute(sql`
    update movement_reasons
    set name = ${name}, status = ${status}, updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: status === current.status ? "movement_reason.updated" : "movement_reason.status_changed",
    entity: "movement_reason",
    entityId: id,
    metadata: { previousName: current.name, name, previousStatus: current.status, status },
  });
  return mapReason(await loadReason(tx, context, id));
}
