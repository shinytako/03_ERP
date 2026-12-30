import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { idSchema, orderSchema } from "@/modules/field-service/schemas";
import { runOrderRead } from "@/modules/field-service/services/access";
import { getOrder, updateDraftOrder } from "@/modules/field-service/services/orders";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const orderId = idSchema.parse(id);
    const payload = await runOrderRead(
      { requestId, userId: session.userId, tenantId: session.tenantId },
      (tx, txContext) => getOrder(tx, txContext, orderId),
    );
    return jsonOk(payload, requestId);
  });
}

/** Guarda el borrador completo: datos y partidas previstas. */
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
        permission: "field_service.orders.draft",
      },
      "field_service.orders.draft",
      (tx, txContext) => updateDraftOrder(tx, txContext, orderId, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
