import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { ModuleRegistryService } from "@/core/modules/registry";
import { MoneyService, type MoneyValue } from "@/core/money/service";
import { InventoryService } from "@/modules/inventory/public";
import { MANUFACTURING_ORIGIN_TYPE } from "../manifest";
import { ManufacturingService, type ConfirmedManufacturingOrderRef } from "../public";
import { isPositive, shownDifference, valueOf, ZERO } from "../values";
import { findProduct } from "./lines";
import type { OrderProgress } from "./totals";

export type ReconciliationResult = "conciliada" | "con_diferencia" | "por_revisar";

type ProductLabel = {
  productId: string;
  sku: string | null;
  productName: string | null;
  unitCode: string | null;
};

type Comparison = ProductLabel & {
  net: string;
  /** Reportado menos neto de almacén. */
  difference: string;
};

/** `net`: entradas menos salidas vigentes. */
export type ReconciledProduct = Comparison & { produced: string };

/** `net`: salidas menos entradas vigentes. */
export type ReconciledInput = Comparison & { used: string };

export type ReconciliationItem = {
  id: string;
  orderId: string;
  folio: string;
  branchId: string;
  confirmedAt: string;
  progress: OrderProgress;
  result: ReconciliationResult;
  finishedProduct: ReconciledProduct;
  inputs: ReconciledInput[];
  movementFolios: string[];
  /** Ajustes vigentes: se muestran, pero no están sumados. */
  adjustmentFolios: string[];
};

/** Órdenes que se comparan por petición: con filtro, una página puede salir corta y traer cursor. */
const MAX_SCANNED = 200;
const BATCH = 50;

/** Un reporte parcial confirmado siempre trae producción o insumos (regla 10). */
function progressOf(order: ConfirmedManufacturingOrderRef, produced: MoneyValue): OrderProgress {
  if (order.finished) {
    return "terminada";
  }
  return isPositive(produced) || order.usedInputs.length > 0 ? "en_proceso" : "sin_reporte";
}

async function reconcileOrder(
  tx: TenantTx,
  context: TenantContext,
  order: ConfirmedManufacturingOrderRef,
): Promise<ReconciliationItem> {
  const movements = (
    await InventoryService.listMovementsByOrigin(tx, context, {
      originType: MANUFACTURING_ORIGIN_TYPE,
      originFolio: order.folio,
    })
  ).filter((item) => item.status === "confirmado" && item.movementType !== "contra-movimiento");
  const adjustments = movements.filter((item) => item.movementType === "ajuste");
  const counted = movements.filter(
    (item) => item.movementType === "entrada" || item.movementType === "salida",
  );

  // Entradas y salidas se suman por separado, de todos los almacenes y lotes:
  // MoneyService no vuelve a leer un neto como "-0.5".
  const moved = new Map<string, { inbound: MoneyValue; outbound: MoneyValue }>();
  for (const movement of counted) {
    for (const line of movement.lines) {
      const current = moved.get(line.productId) ?? { inbound: ZERO, outbound: ZERO };
      const side = movement.movementType === "entrada" ? "inbound" : "outbound";
      moved.set(line.productId, {
        ...current,
        [side]: MoneyService.add(current[side], valueOf(line.quantity)),
      });
    }
  }

  let equal = true;
  /** `forward` suma al neto y `back` le resta. */
  const compare = (
    label: ProductLabel,
    reported: MoneyValue,
    forward: "inbound" | "outbound",
  ): Comparison => {
    const sides = moved.get(label.productId) ?? { inbound: ZERO, outbound: ZERO };
    const ahead = sides[forward];
    const back = sides[forward === "inbound" ? "outbound" : "inbound"];
    const accounted = MoneyService.add(reported, back);
    equal = equal && MoneyService.compare(accounted, ahead) === 0;
    return {
      productId: label.productId,
      sku: label.sku,
      productName: label.productName,
      unitCode: label.unitCode,
      net: shownDifference(ahead, back),
      difference: shownDifference(accounted, ahead),
    };
  };

  const produced = valueOf(order.product.producedQuantity);
  const finishedProduct = {
    ...compare(order.product, produced, "inbound"),
    produced: produced.amount,
  };

  const inputs: ReconciledInput[] = order.usedInputs.map((input) => ({
    ...compare(input, valueOf(input.quantity), "outbound"),
    used: input.quantity,
  }));
  const known = new Set([order.product.productId, ...inputs.map((input) => input.productId)]);
  for (const productId of moved.keys()) {
    if (!known.has(productId)) {
      const product = await findProduct(tx, context, productId);
      const label = {
        productId,
        sku: product?.sku ?? null,
        productName: product?.name ?? null,
        unitCode: product?.unitCode ?? null,
      };
      inputs.push({ ...compare(label, ZERO, "outbound"), used: ZERO.amount });
    }
  }

  return {
    id: order.orderId,
    orderId: order.orderId,
    folio: order.folio,
    branchId: order.branchId,
    confirmedAt: order.confirmedAt,
    progress: progressOf(order, produced),
    result: adjustments.length > 0 ? "por_revisar" : equal ? "conciliada" : "con_diferencia",
    finishedProduct,
    inputs,
    movementFolios: counted.map((item) => item.folio),
    adjustmentFolios: adjustments.map((item) => item.folio),
  };
}

/** Se calcula al abrirla y no guarda nada (regla 27). */
export async function listReconciliation(
  tx: TenantTx,
  context: TenantContext,
  input: {
    from: string;
    to: string;
    branchId?: string;
    result?: ReconciliationResult;
    limit: number;
    cursor?: string;
  },
): Promise<{ items: ReconciliationItem[]; next_cursor: string | null }> {
  if (!(await ModuleRegistryService.isActive(tx, context, "inventory"))) {
    throw new AppError(
      409,
      "conflict",
      "Almacén no está activo. La conciliación necesita sus movimientos.",
    );
  }
  const items: ReconciliationItem[] = [];
  let cursor = input.cursor || undefined;
  let scanned = 0;
  for (;;) {
    const page = await ManufacturingService.listConfirmedOrders(tx, context, {
      confirmedFrom: input.from,
      confirmedTo: input.to,
      limit: BATCH,
      cursor,
    });
    for (const [index, order] of page.items.entries()) {
      scanned += 1;
      cursor = order.orderId;
      if (!input.branchId || order.branchId === input.branchId.toLowerCase()) {
        const item = await reconcileOrder(tx, context, order);
        if (!input.result || item.result === input.result) {
          items.push(item);
        }
      }
      const more = index < page.items.length - 1 || page.next_cursor !== null;
      if (items.length === input.limit || scanned === MAX_SCANNED) {
        return { items, next_cursor: more ? cursor : null };
      }
    }
    if (!page.next_cursor) {
      return { items, next_cursor: null };
    }
  }
}
