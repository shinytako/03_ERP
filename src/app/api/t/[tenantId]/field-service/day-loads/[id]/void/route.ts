import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { idSchema, voidSchema } from "@/modules/field-service/schemas";
import { voidDayLoad } from "@/modules/field-service/services/day-loads";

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
    const body = voidSchema.parse(await request.json());
    const payload = await runIdempotentTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "field_service.days.void",
      },
      "field_service.days.void",
      {
        clientOperationId: body.clientOperationId,
        payload: { loadId, action: "void", branchId, reason: body.reason },
        execute: (tx, txContext) => voidDayLoad(tx, txContext, loadId, body.reason),
      },
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
