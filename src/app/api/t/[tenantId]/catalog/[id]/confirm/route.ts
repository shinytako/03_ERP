import { z } from "zod";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { confirmItem } from "@/modules/catalog/services/items";

const bodySchema = z.object({
  clientOperationId: z.string().uuid(),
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
        permission: "catalog.items.confirm",
      },
      "catalog.items.confirm",
      {
        clientOperationId: body.clientOperationId,
        payload: { itemId: id, action: "confirm" },
        execute: (tx, txContext) => confirmItem(tx, txContext, id),
      },
    );
    return jsonOk(payload, requestId);
  });
}
