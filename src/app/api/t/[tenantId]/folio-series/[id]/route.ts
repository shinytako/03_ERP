import { z } from "zod";
import { requireDeclaredTenant, requireSession, requireSessionCsrf } from "@/core/auth/request-session";
import { runInTenantTx } from "@/core/db/tx";
import { getFolioSeries, updateFolioSeries } from "@/core/folios/series";
import { requireBranchHeader } from "@/core/http/branch";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk, requireMutationOrigin } from "@/core/http/handler";
import { isUuid } from "@/core/ids";

const patchSchema = z.object({
  prefix: z.string().optional(),
  padLength: z.number().int().optional(),
  status: z.enum(["activa", "inactiva"]).optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    if (!isUuid(tenantId) || !isUuid(id)) {
      throw new AppError(400, "bad_request", "Falta la empresa o la serie.");
    }
    const { session } = await requireSession(request);
    requireDeclaredTenant(session, tenantId);
    const branchId = requireBranchHeader(request);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "core.folios.manage",
      },
      "core.folios.manage",
      (tx, txContext) => getFolioSeries(tx, txContext, id),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    requireMutationOrigin(request);
    const { tenantId, id } = await context.params;
    if (!isUuid(tenantId) || !isUuid(id)) {
      throw new AppError(400, "bad_request", "Falta la empresa o la serie.");
    }
    const { session } = await requireSession(request);
    requireDeclaredTenant(session, tenantId);
    requireSessionCsrf(request, session);
    const branchId = requireBranchHeader(request);
    const body = patchSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "core.folios.manage",
      },
      "core.folios.manage",
      (tx, txContext) => updateFolioSeries(tx, txContext, id, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
