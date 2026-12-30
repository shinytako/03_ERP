import { z } from "zod";

/** Cantidad y costo viajan como texto decimal. La fecha no se captura: un campo de más se rechaza. */
export const movementSchema = z.strictObject({
  movementType: z.string(),
  adjustmentDirection: z.string().nullish(),
  reasonId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  partyId: z.string().uuid().nullish(),
  originType: z.string(),
  originFolio: z.string().nullish(),
  lines: z
    .array(
      z.strictObject({
        productId: z.string().uuid(),
        quantity: z.string(),
        lotCode: z.string().nullish(),
        unitCost: z.string().nullish(),
      }),
    )
    .min(1),
});
