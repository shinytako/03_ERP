import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { isUuid } from "@/core/ids";
import { getUser, updateUser } from "@/core/master/users";

const patchSchema = z.object({
  displayName: z.string().optional(),
  roleIds: z.array(z.string().uuid()).optional(),
  branchIds: z.array(z.string().uuid()).optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    if (!isUuid(id)) {
      throw new AppError(400, "bad_request", "Falta la cuenta.");
    }
    const { session } = await readTenantRequest(request, tenantId);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.users.manage",
      },
      "core.users.manage",
      (tx, txContext) => getUser(tx, txContext, id),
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
      throw new AppError(400, "bad_request", "Falta la cuenta.");
    }
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const body = patchSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.users.manage",
      },
      "core.users.manage",
      (tx, txContext) => updateUser(tx, txContext, id, body),
    );
    return jsonOk(payload, requestId);
  });
}
