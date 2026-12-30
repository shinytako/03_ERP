import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { updateReason } from "@/modules/inventory/services/reasons";

const idSchema = z.string().uuid();
const patchSchema = z.object({
  name: z.string().optional(),
  status: z.string().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const reasonId = idSchema.parse(id);
    const body = patchSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "inventory.reasons.manage",
      },
      "inventory.reasons.manage",
      (tx, txContext) => updateReason(tx, txContext, reasonId, body),
    );
    return jsonOk(payload, requestId);
  });
}
