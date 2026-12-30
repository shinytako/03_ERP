import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { dayLoadSchema, idSchema } from "@/modules/field-service/schemas";
import { getDayLoad, updateDraftDayLoad } from "@/modules/field-service/services/day-loads";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const loadId = idSchema.parse(id);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "field_service.days.read",
      },
      "field_service.days.read",
      (tx, txContext) => getDayLoad(tx, txContext, loadId),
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
    const loadId = idSchema.parse(id);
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
      (tx, txContext) => updateDraftDayLoad(tx, txContext, loadId, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
