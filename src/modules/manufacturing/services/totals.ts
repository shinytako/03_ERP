import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { MoneyService, type MoneyValue } from "@/core/money/service";
import { quantityFromDb, ZERO } from "../values";
import { uuidList } from "./access";

export type OrderProgress = "sin_reporte" | "en_proceso" | "terminada";

export type Production = {
  progress: OrderProgress;
  produced: MoneyValue;
};

export type UsedInput = {
  productId: string;
  sku: string;
  productName: string;
  unitCode: string;
  quantity: MoneyValue;
};

export const NO_PRODUCTION: Production = { progress: "sin_reporte", produced: ZERO };

/** Avance y producido total de cada orden, deducidos de sus reportes confirmados (SPEC §3.4 y §3.6). */
export async function readProduction(
  tx: TenantTx,
  context: TenantContext,
  orderIds: string[],
): Promise<Map<string, Production>> {
  const totals = new Map<string, Production>();
  if (orderIds.length === 0) {
    return totals;
  }
  const rows = await tx.execute<{
    order_id: string;
    report_type: string;
    produced_quantity: string;
    produced_quantity_scale: number;
  }>(sql`
    select order_id, report_type, produced_quantity, produced_quantity_scale
    from manufacturing_reports
    where tenant_id = ${context.tenantId}::uuid
      and status = 'confirmado'
      and order_id in (${uuidList(orderIds)})
  `);
  for (const row of rows) {
    const previous = totals.get(row.order_id) ?? NO_PRODUCTION;
    totals.set(row.order_id, {
      progress:
        row.report_type === "final" || previous.progress === "terminada"
          ? "terminada"
          : "en_proceso",
      produced: MoneyService.add(
        previous.produced,
        quantityFromDb(row.produced_quantity, row.produced_quantity_scale),
      ),
    });
  }
  return totals;
}

/**
 * Usado total por orden e insumo. El nombre y la unidad son los copiados en la orden si el insumo
 * estaba previsto; si no, los del reporte más reciente (SPEC §3.10).
 */
export async function readUsedInputs(
  tx: TenantTx,
  context: TenantContext,
  orderIds: string[],
): Promise<Map<string, Map<string, UsedInput>>> {
  const totals = new Map<string, Map<string, UsedInput>>();
  if (orderIds.length === 0) {
    return totals;
  }
  const rows = await tx.execute<{
    order_id: string;
    product_id: string;
    sku: string;
    product_name: string;
    unit_code: string;
    quantity: string;
    quantity_scale: number;
  }>(sql`
    select r.order_id, l.product_id,
           coalesce(p.sku, l.sku) as sku,
           coalesce(p.product_name, l.product_name) as product_name,
           coalesce(p.unit_code, l.unit_code) as unit_code,
           l.quantity, l.quantity_scale
    from manufacturing_reports r
    join manufacturing_report_lines l
      on l.tenant_id = r.tenant_id and l.report_id = r.id and l.removed_at is null
    left join manufacturing_order_lines p
      on p.tenant_id = r.tenant_id and p.order_id = r.order_id
     and p.product_id = l.product_id and p.removed_at is null
    where r.tenant_id = ${context.tenantId}::uuid
      and r.status = 'confirmado'
      and r.order_id in (${uuidList(orderIds)})
    order by r.confirmed_at, r.id, l.id
  `);
  for (const row of rows) {
    const inputs = totals.get(row.order_id) ?? new Map<string, UsedInput>();
    totals.set(row.order_id, inputs);
    inputs.set(row.product_id, {
      productId: row.product_id,
      sku: row.sku,
      productName: row.product_name,
      unitCode: row.unit_code,
      quantity: MoneyService.add(
        inputs.get(row.product_id)?.quantity ?? ZERO,
        quantityFromDb(row.quantity, row.quantity_scale),
      ),
    });
  }
  return totals;
}
