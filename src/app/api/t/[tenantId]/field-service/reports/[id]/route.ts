import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { idSchema, reportSchema } from "@/modules/field-service/schemas";
import { getReport, updateDraftReport } from "@/modules/field-service/services/reports";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const reportId = idSchema.parse(id);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "field_service.reports.read",
      },
      "field_service.reports.read",
      (tx, txContext) => getReport(tx, txContext, reportId),
    );
    return jsonOk(payload, requestId);
  });
}

/** Guarda el borrador completo: datos y partidas usadas. */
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
    const reportId = idSchema.parse(id);
    const body = reportSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "field_service.reports.draft",
      },
      "field_service.reports.draft",
      (tx, txContext) => updateDraftReport(tx, txContext, reportId, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
