import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { idSchema, voidSchema } from "@/modules/field-service/schemas";
import { voidReport } from "@/modules/field-service/services/reports";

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
    const reportId = idSchema.parse(id);
    const body = voidSchema.parse(await request.json());
    const payload = await runIdempotentTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "field_service.reports.void",
      },
      "field_service.reports.void",
      {
        clientOperationId: body.clientOperationId,
        payload: { reportId, action: "void", branchId, reason: body.reason },
        execute: (tx, txContext) => voidReport(tx, txContext, reportId, body.reason),
      },
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
