import { z } from "zod";

export const idSchema = z.string().uuid();

/** Las cantidades viajan como texto decimal. Un campo de más, como una fecha, un costo o una merma, se rechaza. */
const linesSchema = z
  .array(z.strictObject({ productId: z.string().uuid(), quantity: z.string() }))
  .default([]);

export const orderSchema = z.strictObject({
  productId: z.string().uuid(),
  requestedQuantity: z.string(),
  notes: z.string().nullish(),
  lines: linesSchema,
});

/** Sin orden: la fija la ruta al crear el reporte y no cambia. */
export const reportSchema = z.strictObject({
  reportType: z.string().nullish(),
  producedQuantity: z.string().nullish(),
  notes: z.string().nullish(),
  lines: linesSchema,
});

export const operationSchema = z.strictObject({ clientOperationId: z.string().uuid() });

export const voidSchema = z.strictObject({
  clientOperationId: z.string().uuid(),
  reason: z.string(),
});

export const reconciliationSchema = z.object({
  from: z.string(),
  to: z.string(),
  branchId: z.string().uuid().optional(),
  result: z.enum(["conciliada", "con_diferencia", "por_revisar"]).optional(),
});
