import { z } from "zod";

/** Cantidades y días viajan como texto decimal. Un campo de más se rechaza. */
const linesSchema = z.array(z.strictObject({ itemId: z.string().uuid(), quantity: z.string() }));

export const idSchema = z.string().uuid();

export const orderSchema = z.strictObject({
  partyId: z.string().uuid(),
  description: z.string(),
  serviceAddress: z.string().nullish(),
  siteContact: z.string().nullish(),
  scheduledOn: z.string().nullish(),
  lines: linesSchema.default([]),
});

export const technicianSchema = z.strictObject({
  userId: z.string().uuid(),
  reason: z.string().nullish(),
});

export const reportSchema = z.strictObject({
  occurredAt: z.iso.datetime({ offset: true }),
  workDone: z.string().nullish(),
  result: z.string().nullish(),
  observations: z.string().nullish(),
  receivedByName: z.string().nullish(),
  lines: linesSchema.default([]),
});

export const dayLoadSchema = z.strictObject({
  partyId: z.string().uuid(),
  days: z.string(),
  expiresOn: z.string(),
  reference: z.string().nullish(),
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
