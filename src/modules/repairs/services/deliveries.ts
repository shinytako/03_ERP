import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { uuidv7 } from "@/core/ids";
import { isoOf, requireMotive, requireText } from "../values";
import { lockOrder, orderRecord, progressOf, type OrderRecord } from "./orders";

/** Solo una orden terminada y sin borradores de reporte se entrega, con la fecha del servidor (reglas 12 y 13). */
export async function registerDelivery(
  tx: TenantTx,
  context: TenantContext,
  orderId: string,
  input: { invoiceRef: string; deliveryMethod: string },
): Promise<OrderRecord> {
  const order = await lockOrder(tx, context, orderId);
  const invoiceRef = requireText(input.invoiceRef, "La factura es obligatoria.");
  const deliveryMethod = requireText(input.deliveryMethod, "El medio de entrega es obligatorio.");
  if (order.status !== "confirmado") {
    throw new AppError(409, "conflict", "Solo se entrega el equipo de una orden confirmada.");
  }
  const progress = progressOf(order);
  if (progress === "entregada") {
    throw new AppError(409, "conflict", "El equipo ya se entregó.");
  }
  if (progress !== "terminada") {
    throw new AppError(
      409,
      "conflict",
      "La orden no está terminada. Confirma antes un reporte con resultado terminado.",
    );
  }
  if (order.has_draft_reports) {
    throw new AppError(
      409,
      "conflict",
      "La orden tiene un borrador de reporte. Confírmalo o descártalo antes de entregar.",
    );
  }
  const id = uuidv7();
  const rows = await tx.execute<{ delivered_at: Date | string }>(sql`
    insert into repair_deliveries (
      id, tenant_id, order_id, invoice_ref, delivery_method, delivered_at,
      created_by, created_at, updated_by, updated_at
    ) values (
      ${id}::uuid, ${context.tenantId}::uuid, ${order.id}::uuid, ${invoiceRef}, ${deliveryMethod},
      clock_timestamp(), ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
    returning delivered_at
  `);
  // El medio de entrega no va a la bitácora: puede llevar el nombre de una persona (SPEC §3.13).
  await AuditService.record(tx, context, {
    action: "repair_delivery.created",
    entity: "repair_delivery",
    entityId: id,
    metadata: {
      orderId: order.id,
      orderFolio: order.folio,
      invoiceRef,
      deliveredAt: isoOf(rows[0]?.delivered_at ?? ""),
    },
  });
  return orderRecord(tx, context, orderId);
}

/** La orden vuelve a terminada y la entrega anulada conserva su fecha (regla 14). */
export async function voidDelivery(
  tx: TenantTx,
  context: TenantContext,
  orderId: string,
  reason: string,
): Promise<OrderRecord> {
  const order = await lockOrder(tx, context, orderId);
  const motive = requireMotive(reason);
  if (!order.delivery_id) {
    throw new AppError(409, "conflict", "La orden no tiene una entrega vigente.");
  }
  await tx.execute(sql`select set_config('app.void_reason', ${motive}, true)`);
  await tx.execute(sql`
    update repair_deliveries
    set voided_at = clock_timestamp(), updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${order.delivery_id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "repair_delivery.voided",
    entity: "repair_delivery",
    entityId: order.delivery_id,
    reason: motive,
    metadata: { orderId: order.id, orderFolio: order.folio, invoiceRef: order.invoice_ref },
  });
  return orderRecord(tx, context, orderId);
}
