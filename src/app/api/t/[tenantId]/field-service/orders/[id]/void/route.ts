import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { idSchema, voidSchema } from "@/modules/field-service/schemas";
import { voidOrder } from "@/modules/field-service/services/orders";

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session, branchId } = await readTenantRequest(request, tenantId, {
      mutation: true,
      requireBranch: true,
    });
    const orderId = idSchema.parse(id);
    const body = voidSchema.parse(await request.json());
    const payload = await runIdempotentTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "field_service.orders.void",
      },
      "field_service.orders.void",
      {
        clientOperationId: body.clientOperationId,
        payload: { orderId, action: "void", branchId, reason: body.reason },
        execute: (tx, txContext) => voidOrder(tx, txContext, orderId, body.reason),
      },
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
