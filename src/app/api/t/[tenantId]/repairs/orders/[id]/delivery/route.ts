import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { deliverySchema, idSchema } from "@/modules/repairs/schemas";
import { registerDelivery } from "@/modules/repairs/services/deliveries";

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
    const { clientOperationId, ...delivery } = deliverySchema.parse(await request.json());
    const payload = await runIdempotentTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "repairs.deliveries.confirm",
      },
      "repairs.deliveries.confirm",
      {
        clientOperationId,
        payload: { orderId, action: "deliver", branchId, ...delivery },
        execute: (tx, txContext) => registerDelivery(tx, txContext, orderId, delivery),
      },
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
