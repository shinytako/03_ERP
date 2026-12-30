import { sql } from "drizzle-orm";
import type { TenantContext, TenantTx } from "@/core/db/tx";

/** Candado de transacción por producto. Se toma antes de las existencias y del folio. */
export async function lockProduct(
  tx: TenantTx,
  context: TenantContext,
  productId: string,
  mode: "shared" | "exclusive",
): Promise<void> {
  const key = `inventory.product:${context.tenantId}:${productId.toLowerCase()}`;
  await tx.execute(
    mode === "shared"
      ? sql`select pg_advisory_xact_lock_shared(hashtextextended(${key}, 0))`
      : sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
  );
}
