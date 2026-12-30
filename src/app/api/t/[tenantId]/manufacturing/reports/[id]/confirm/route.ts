import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { idSchema, operationSchema } from "@/modules/manufacturing/schemas";
import { confirmReport } from "@/modules/manufacturing/services/reports";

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
    const body = operationSchema.parse(await request.json());
    const payload = await runIdempotentTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "manufacturing.reports.confirm",
      },
      "manufacturing.reports.confirm",
      {
        clientOperationId: body.clientOperationId,
        payload: { reportId, action: "confirm", branchId },
        execute: (tx, txContext) => confirmReport(tx, txContext, reportId),
      },
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
