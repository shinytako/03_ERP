import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { idSchema, technicianSchema } from "@/modules/field-service/schemas";
import { assignTechnician } from "@/modules/field-service/services/orders";

export async function PUT(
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
    const body = technicianSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "field_service.orders.assign",
      },
      "field_service.orders.assign",
      (tx, txContext) => assignTechnician(tx, txContext, orderId, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
