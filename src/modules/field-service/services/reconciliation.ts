import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { MoneyService, type MoneyValue, type WrittenScale } from "@/core/money/service";
import { ModuleRegistryService } from "@/core/modules/registry";
import { InventoryService } from "@/modules/inventory/public";
import { FieldServiceService, type ConfirmedServiceOrderRef } from "../public";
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
  order: ConfirmedServiceOrderRef,
): Promise<ReconciliationItem> {
  const movements = (
    await InventoryService.listMovementsByOrigin(tx, context, {
      originType: "field_service",
      originFolio: order.folio,
    })
  ).filter((item) => item.status === "confirmado" && item.movementType !== "contra-movimiento");
  const adjustments = movements.filter((item) => item.movementType === "ajuste");
  const counted = movements.filter((item) => item.movementType !== "ajuste");

  const net = new Map<string, MoneyValue>();
  for (const movement of counted) {
    for (const line of movement.lines) {
      const current = net.get(line.productId) ?? ZERO;
      const quantity = valueOf(line.quantity);
      net.set(
        line.productId,
        movement.movementType === "salida"
          ? MoneyService.add(current, quantity)
          : MoneyService.subtract(current, quantity),
      );
    }
  }

  // Un servicio no se compara: el tipo viene copiado del reporte, no de Catálogo.
  const usedProducts = order.usedItems.filter((item) => item.itemType === "producto");
  const products: ReconciliationProduct[] = [];
  const compare = (
    label: Pick<ReconciliationProduct, "itemId" | "sku" | "itemName" | "unitCode">,
    used: MoneyValue,
  ) => {
    const moved = net.get(label.itemId) ?? ZERO;
    products.push({
      itemId: label.itemId,
      sku: label.sku,
      itemName: label.itemName,
      unitCode: label.unitCode,
      used: used.amount,
      net: moved.amount,
      difference: MoneyService.subtract(used, moved).amount,
    });
  };
  for (const item of usedProducts) {
    compare(item, valueOf(item.quantity));
  }
  for (const productId of net.keys()) {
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

  const equal = products.every(
    (item) => MoneyService.compare(valueOf(item.used), valueOf(item.net)) === 0,
  );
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

/** Se calcula al abrirla y no guarda nada (regla 21). */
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
    const page = await FieldServiceService.listConfirmedOrders(tx, context, {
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
