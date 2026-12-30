import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { isUuid } from "@/core/ids";
import { getBranch, updateBranch } from "@/core/master/branches";

const patchSchema = z.object({
  name: z.string().optional(),
  status: z.enum(["activa", "inactiva"]).optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    if (!isUuid(id)) {
      throw new AppError(400, "bad_request", "Falta la sucursal.");
    }
    const { session, branchId } = await readTenantRequest(request, tenantId, {
      requireBranch: true,
    });
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "core.branches.manage",
      },
      "core.branches.manage",
      (tx, txContext) => getBranch(tx, txContext, id),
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
    const { tenantId, id } = await context.params;
    if (!isUuid(id)) {
      throw new AppError(400, "bad_request", "Falta la sucursal.");
    }
    const { session, branchId } = await readTenantRequest(request, tenantId, {
      mutation: true,
      requireBranch: true,
    });
    const body = patchSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "core.branches.manage",
      },
      "core.branches.manage",
      (tx, txContext) => updateBranch(tx, txContext, id, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
