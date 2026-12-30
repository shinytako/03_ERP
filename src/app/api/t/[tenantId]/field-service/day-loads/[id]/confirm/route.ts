import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { idSchema, operationSchema } from "@/modules/field-service/schemas";
import { confirmDayLoad } from "@/modules/field-service/services/day-loads";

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
    const loadId = idSchema.parse(id);
    const body = operationSchema.parse(await request.json());
    const payload = await runIdempotentTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "field_service.days.confirm",
      },
      "field_service.days.confirm",
      {
        clientOperationId: body.clientOperationId,
        payload: { loadId, action: "confirm", branchId },
        execute: (tx, txContext) => confirmDayLoad(tx, txContext, loadId),
      },
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
