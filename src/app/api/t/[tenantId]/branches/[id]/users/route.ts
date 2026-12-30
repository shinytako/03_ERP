import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { isUuid } from "@/core/ids";
import { assignBranchUsers } from "@/core/master/branches";

const putSchema = z.object({
  userIds: z.array(z.string().uuid()),
});

export async function PUT(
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
    const body = putSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "core.branches.manage",
      },
      "core.branches.manage",
      (tx, txContext) => assignBranchUsers(tx, txContext, id, body.userIds),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
