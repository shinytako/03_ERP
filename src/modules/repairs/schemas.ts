import { z } from "zod";

export const idSchema = z.string().uuid();

/** Un campo de más se rechaza en todos los cuerpos. */
export const orderSchema = z.strictObject({
  partyId: z.string().uuid(),
  equipmentDescription: z.string(),
  brand: z.string().nullish(),
  model: z.string().nullish(),
  serialNumber: z.string().nullish(),
  reportedIssue: z.string(),
});

/** Las cantidades viajan como texto decimal. */
export const reportSchema = z.strictObject({
  workDone: z.string().nullish(),
  result: z.string().nullish(),
  lines: z
    .array(z.strictObject({ itemId: z.string().uuid(), quantity: z.string() }))
    .default([]),
});

export const operationSchema = z.strictObject({ clientOperationId: z.string().uuid() });

export const voidSchema = z.strictObject({
  clientOperationId: z.string().uuid(),
  reason: z.string(),
});

/** Sin fecha: la de salida la pone el servidor (SPEC §3.12, regla 13). */
export const deliverySchema = z.strictObject({
  clientOperationId: z.string().uuid(),
  invoiceRef: z.string(),
  deliveryMethod: z.string(),
});

export const reconciliationSchema = z.object({
  from: z.string(),
  to: z.string(),
  branchId: z.string().uuid().optional(),
  result: z.enum(["conciliada", "con_diferencia", "por_revisar"]).optional(),
});
