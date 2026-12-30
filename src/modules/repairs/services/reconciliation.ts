import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { MoneyService, type MoneyValue, type WrittenScale } from "@/core/money/service";
import { ModuleRegistryService } from "@/core/modules/registry";
import { InventoryService } from "@/modules/inventory/public";
import { REPAIR_ORIGIN_TYPE } from "../manifest";
import { RepairsService, type ConfirmedRepairOrderRef } from "../public";
import { ZERO } from "../values";
import { findItem } from "./lines";

export type ReconciliationResult = "conciliada" | "con_diferencia" | "por_revisar";

export type ReconciliationProduct = {
  itemId: string;
  sku: string | null;
  itemName: string | null;
  unitCode: string | null;
  used: string;
  /** Salidas menos entradas vigentes de ese origen. */
  net: string;
  /** Usado menos neto de almacén. */
  difference: string;
};

export type ReconciliationItem = {
  id: string;
  orderId: string;
  folio: string;
  branchId: string;
  confirmedAt: string;
  result: ReconciliationResult;
  products: ReconciliationProduct[];
  movementFolios: string[];
  /** Ajustes vigentes: se muestran, pero no están sumados. */
  adjustmentFolios: string[];
};

/** Órdenes que se comparan por petición: con filtro, una página puede salir corta y traer cursor. */
const MAX_SCANNED = 200;
const BATCH = 50;

function valueOf(text: string): MoneyValue {
  return { amount: text, writtenScale: (text.split(".")[1]?.length ?? 0) as WrittenScale };
}

async function reconcileOrder(
  tx: TenantTx,
  context: TenantContext,
  order: ConfirmedRepairOrderRef,
): Promise<ReconciliationItem> {
  const movements = (
    await InventoryService.listMovementsByOrigin(tx, context, {
      originType: REPAIR_ORIGIN_TYPE,
      originFolio: order.folio,
    })
  ).filter((item) => item.status === "confirmado" && item.movementType !== "contra-movimiento");
  const adjustments = movements.filter((item) => item.movementType === "ajuste");
  const counted = movements.filter((item) => item.movementType !== "ajuste");

  // Salidas y entradas se suman por separado: MoneyService no vuelve a leer un neto como "-0.5".
  const moved = new Map<string, { out: MoneyValue; back: MoneyValue }>();
  for (const movement of counted) {
    for (const line of movement.lines) {
      const current = moved.get(line.productId) ?? { out: ZERO, back: ZERO };
      const quantity = valueOf(line.quantity);
      moved.set(
        line.productId,
        movement.movementType === "salida"
          ? { ...current, out: MoneyService.add(current.out, quantity) }
          : { ...current, back: MoneyService.add(current.back, quantity) },
      );
    }
  }

  // Un servicio no se compara: el tipo viene copiado del reporte, no de Catálogo.
  const usedProducts = order.usedItems.filter((item) => item.itemType === "producto");
  const products: ReconciliationProduct[] = [];
  let equal = true;
  const compare = (
    label: Pick<ReconciliationProduct, "itemId" | "sku" | "itemName" | "unitCode">,
    used: MoneyValue,
  ) => {
    const { out, back } = moved.get(label.itemId) ?? { out: ZERO, back: ZERO };
    const accounted = MoneyService.add(used, back);
    equal = equal && MoneyService.compare(accounted, out) === 0;
    products.push({
      itemId: label.itemId,
      sku: label.sku,
      itemName: label.itemName,
      unitCode: label.unitCode,
      used: used.amount,
      net: MoneyService.subtract(out, back).amount,
      difference: MoneyService.subtract(accounted, out).amount,
    });
  };
  for (const item of usedProducts) {
    compare(item, valueOf(item.quantity));
  }
  for (const productId of moved.keys()) {
    if (!usedProducts.some((item) => item.itemId === productId)) {
      const item = await findItem(tx, context, productId);
      compare(
        {
          itemId: productId,
          sku: item?.sku ?? null,
          itemName: item?.name ?? null,
          unitCode: item?.unitCode ?? null,
        },
        ZERO,
      );
    }
  }

  return {
    id: order.orderId,
    orderId: order.orderId,
    folio: order.folio,
    branchId: order.branchId,
    confirmedAt: order.confirmedAt,
    result: adjustments.length > 0 ? "por_revisar" : equal ? "conciliada" : "con_diferencia",
    products,
    movementFolios: counted.map((item) => item.folio),
    adjustmentFolios: adjustments.map((item) => item.folio),
  };
}

/** Se calcula al abrirla y no guarda nada (regla 19). */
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
  let cursor = input.cursor;
  let scanned = 0;
  for (;;) {
    const page = await RepairsService.listConfirmedOrders(tx, context, {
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
