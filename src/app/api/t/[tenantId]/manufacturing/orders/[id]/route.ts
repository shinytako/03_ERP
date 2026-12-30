import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { idSchema, orderSchema } from "@/modules/manufacturing/schemas";
import { getOrder, updateDraftOrder } from "@/modules/manufacturing/services/orders";

/** El avance, los totales y las diferencias viajan dentro de la orden. */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const orderId = idSchema.parse(id);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "manufacturing.orders.read",
      },
      "manufacturing.orders.read",
      (tx, txContext) => getOrder(tx, txContext, orderId),
    );
    return jsonOk(payload, requestId);
  });
}

export async function PATCH(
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
    const body = orderSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "manufacturing.orders.draft",
      },
      "manufacturing.orders.draft",
      (tx, txContext) => updateDraftOrder(tx, txContext, orderId, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
