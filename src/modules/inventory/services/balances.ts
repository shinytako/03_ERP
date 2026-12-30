import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { uuidv7 } from "@/core/ids";
import { MoneyService } from "@/core/money/service";
import { emptyBalance, moneyFromDb, type BalanceState } from "../costing";

export type StockKey = { productId: string; lotId: string | null };

export type LockedBalance = StockKey & { previous: BalanceState; current: BalanceState };

export type LockedBalances = Map<string, LockedBalance>;

function keyOf(key: StockKey): string {
  return `${key.productId}:${key.lotId ?? ""}`;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Orden único de bloqueo dentro de un almacén: producto y lote (000B §4.2). */
export function sortedKeys(keys: StockKey[]): StockKey[] {
  const unique = new Map(keys.map((key) => [keyOf(key), key]));
  return [...unique.values()].sort((a, b) => compareText(keyOf(a), keyOf(b)));
}

export async function lockBalances(
  tx: TenantTx,
  context: TenantContext,
  warehouseId: string,
  keys: StockKey[],
): Promise<LockedBalances> {
  const ordered = sortedKeys(keys);
  const zero = emptyBalance();
  for (const key of ordered) {
    await tx.execute(sql`
      insert into inventory_balances (
        tenant_id, warehouse_id, product_id, lot_id,
        quantity, quantity_scale, unit_cost, unit_cost_scale, stock_value, stock_value_scale,
        updated_by, updated_at
      ) values (
        ${context.tenantId}::uuid, ${warehouseId}::uuid, ${key.productId}::uuid, ${key.lotId}::uuid,
        ${zero.quantity.amount}::numeric, ${zero.quantity.writtenScale},
        ${zero.unitCost.amount}::numeric, ${zero.unitCost.writtenScale},
        ${zero.stockValue.amount}::numeric, ${zero.stockValue.writtenScale},
        ${context.userId}::uuid, now()
      )
      on conflict do nothing
    `);
  }
  const locked: LockedBalances = new Map();
  for (const key of ordered) {
    const rows = await tx.execute<{
      quantity: string;
      quantity_scale: number;
      unit_cost: string;
      unit_cost_scale: number;
      stock_value: string;
      stock_value_scale: number;
    }>(sql`
      select quantity, quantity_scale, unit_cost, unit_cost_scale, stock_value, stock_value_scale
      from inventory_balances
      where tenant_id = ${context.tenantId}::uuid
        and warehouse_id = ${warehouseId}::uuid
        and product_id = ${key.productId}::uuid
        and lot_id is not distinct from ${key.lotId}::uuid
      for update
    `);
    const row = rows[0];
    if (!row) {
      throw new AppError(500, "internal", "No se pudo bloquear la existencia.");
    }
    const state: BalanceState = {
      quantity: moneyFromDb(row.quantity, row.quantity_scale),
      unitCost: moneyFromDb(row.unit_cost, row.unit_cost_scale),
      stockValue: moneyFromDb(row.stock_value, row.stock_value_scale),
    };
    locked.set(keyOf(key), { ...key, previous: state, current: state });
  }
  return locked;
}

export function balanceFor(balances: LockedBalances, key: StockKey): LockedBalance {
  const balance = balances.get(keyOf(key));
  if (!balance) {
    throw new AppError(500, "internal", "La existencia no está bloqueada.");
  }
  return balance;
}

export async function saveBalances(
  tx: TenantTx,
  context: TenantContext,
  warehouseId: string,
  balances: LockedBalances,
): Promise<void> {
  for (const balance of balances.values()) {
    const { quantity, unitCost, stockValue } = balance.current;
    await tx.execute(sql`
      update inventory_balances
      set quantity = ${quantity.amount}::numeric,
          quantity_scale = ${quantity.writtenScale},
          unit_cost = ${unitCost.amount}::numeric,
          unit_cost_scale = ${unitCost.writtenScale},
          stock_value = ${stockValue.amount}::numeric,
          stock_value_scale = ${stockValue.writtenScale},
          updated_by = ${context.userId}::uuid,
          updated_at = now()
      where tenant_id = ${context.tenantId}::uuid
        and warehouse_id = ${warehouseId}::uuid
        and product_id = ${balance.productId}::uuid
        and lot_id is not distinct from ${balance.lotId}::uuid
    `);
  }
}

/** Bitácora del cambio de costo, solo cuando el promedio cambió (SPEC-ALMACEN §3.7). */
export async function auditCostChanges(
  tx: TenantTx,
  context: TenantContext,
  input: { warehouseId: string; movementId: string; folio: string; balances: LockedBalances },
): Promise<void> {
  for (const balance of input.balances.values()) {
    if (MoneyService.compare(balance.previous.unitCost, balance.current.unitCost) === 0) {
      continue;
    }
    await AuditService.record(tx, context, {
      action: "inventory_balance.cost_changed",
      entity: "inventory_movement",
      entityId: input.movementId,
      metadata: {
        folio: input.folio,
        warehouseId: input.warehouseId,
        productId: balance.productId,
        lotId: balance.lotId,
        previousUnitCost: balance.previous.unitCost.amount,
        unitCost: balance.current.unitCost.amount,
      },
    });
  }
}

function lotKey(productId: string, lotCode: string): string {
  return `${productId}:${lotCode}`;
}

/**
 * Resuelve los lotes de las partidas. Solo una entrada crea el lote; los demás
 * movimientos exigen que ya exista en ese almacén.
 */
export async function resolveLots(
  tx: TenantTx,
  context: TenantContext,
  warehouseId: string,
  lines: Array<{ productId: string; lotCode: string | null }>,
  createMissing: boolean,
): Promise<(productId: string, lotCode: string | null) => string | null> {
  const wanted = new Map<string, { productId: string; lotCode: string }>();
  for (const { productId, lotCode } of lines) {
    if (lotCode !== null) {
      wanted.set(lotKey(productId, lotCode), { productId, lotCode });
    }
  }
  const ids = new Map<string, string>();
  for (const [key, lot] of [...wanted].sort(([a], [b]) => compareText(a, b))) {
    if (createMissing) {
      await tx.execute(sql`
        insert into inventory_lots (
          id, tenant_id, warehouse_id, product_id, code, created_by, created_at
        ) values (
          ${uuidv7()}::uuid, ${context.tenantId}::uuid, ${warehouseId}::uuid, ${lot.productId}::uuid,
          ${lot.lotCode}, ${context.userId}::uuid, now()
        )
        on conflict (tenant_id, warehouse_id, product_id, code) do nothing
      `);
    }
    const rows = await tx.execute<{ id: string }>(sql`
      select id from inventory_lots
      where tenant_id = ${context.tenantId}::uuid
        and warehouse_id = ${warehouseId}::uuid
        and product_id = ${lot.productId}::uuid
        and code = ${lot.lotCode}
    `);
    const id = rows[0]?.id;
    if (!id) {
      throw new AppError(409, "conflict", `El lote ${lot.lotCode} no existe en ese almacén.`);
    }
    ids.set(key, id);
  }
  return (productId, lotCode) =>
    lotCode === null ? null : (ids.get(lotKey(productId, lotCode)) ?? null);
}
