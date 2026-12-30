import { z } from "zod";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { voidItem } from "@/modules/catalog/services/items";

const bodySchema = z.object({
  clientOperationId: z.string().uuid(),
  reason: z.string(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const body = bodySchema.parse(await request.json());
    const payload = await runIdempotentTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "catalog.items.void",
      },
      "catalog.items.void",
      {
        clientOperationId: body.clientOperationId,
        payload: { itemId: id, action: "void", reason: body.reason },
        execute: (tx, txContext) => voidItem(tx, txContext, id, body.reason),
      },
    );
    return jsonOk(payload, requestId);
  });
}
