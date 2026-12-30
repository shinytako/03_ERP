import { sql } from "drizzle-orm";
import { AuditService } from "../audit/record.ts";
import { MODULE_KEYS } from "../bootstrap/seed.ts";
import type { TenantContext, TenantTx } from "../db/tx.ts";
import { AppError } from "../http/errors.ts";
import { BuiltModules } from "./built-modules.ts";

export type ModuleItem = { moduleKey: string; status: string };

export async function listModules(
  tx: TenantTx,
  context: TenantContext,
): Promise<{ items: ModuleItem[] }> {
  const rows = await tx.execute<{ module_key: string; status: string }>(sql`
    select module_key, status from tenant_modules
    where tenant_id = ${context.tenantId}::uuid
    order by module_key
  `);
  return {
    items: rows.map((row) => ({ moduleKey: row.module_key, status: row.status })),
  };
}

export async function updateModule(
  tx: TenantTx,
  context: TenantContext,
  input: { moduleKey: string; status: string },
): Promise<ModuleItem> {
  if (!MODULE_KEYS.includes(input.moduleKey as (typeof MODULE_KEYS)[number])) {
    throw new AppError(400, "bad_request", "El módulo no está declarado.");
  }
  if (input.status !== "activo" && input.status !== "inactivo") {
    throw new AppError(400, "bad_request", "El estado del módulo no es válido.");
  }
  if (input.moduleKey === "core" && input.status !== "activo") {
    throw new AppError(409, "conflict", "El núcleo no se puede desactivar.");
  }
  if (input.status === "activo" && !BuiltModules.has(input.moduleKey)) {
    throw new AppError(409, "conflict", "Ese módulo todavía no está construido.");
  }
  const current = await tx.execute<{ status: string }>(sql`
    select status from tenant_modules
    where tenant_id = ${context.tenantId}::uuid and module_key = ${input.moduleKey}
  `);
  if (!current[0]) {
    throw new AppError(404, "not_found", "El módulo no existe en esta empresa.");
  }
  await tx.execute(sql`
    update tenant_modules
    set status = ${input.status},
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and module_key = ${input.moduleKey}
  `);
  await AuditService.record(tx, context, {
    action: "module.updated",
    entity: "tenant_module",
    entityId: context.tenantId,
    metadata: { moduleKey: input.moduleKey, status: input.status },
  });
  return { moduleKey: input.moduleKey, status: input.status };
}
