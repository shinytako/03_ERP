import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { isUuid } from "@/core/ids";
import { getRole, updateRole } from "@/core/master/roles";

const patchSchema = z.object({
  name: z.string().optional(),
  status: z.enum(["activo", "inactivo"]).optional(),
  permissionCodes: z.array(z.string()).optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    if (!isUuid(id)) {
      throw new AppError(400, "bad_request", "Falta el rol.");
    }
    const { session } = await readTenantRequest(request, tenantId);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.roles.manage",
      },
      "core.roles.manage",
      (tx, txContext) => getRole(tx, txContext, id),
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
      throw new AppError(400, "bad_request", "Falta el rol.");
    }
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const body = patchSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.roles.manage",
      },
      "core.roles.manage",
      (tx, txContext) => updateRole(tx, txContext, id, body),
    );
    return jsonOk(payload, requestId);
  });
}
