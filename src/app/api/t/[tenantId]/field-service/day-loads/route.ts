import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { dayLoadSchema } from "@/modules/field-service/schemas";
import { createDayLoad } from "@/modules/field-service/services/day-loads";

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session, branchId } = await readTenantRequest(request, tenantId, {
      mutation: true,
      requireBranch: true,
    });
    const body = dayLoadSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "field_service.days.draft",
      },
      "field_service.days.draft",
      (tx, txContext) => createDayLoad(tx, txContext, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
