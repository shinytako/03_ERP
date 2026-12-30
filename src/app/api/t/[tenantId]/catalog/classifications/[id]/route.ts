import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { updateClassification } from "@/modules/catalog/services/classifications";

const patchSchema = z.object({
  name: z.string().optional(),
  manufacturable: z.boolean().optional(),
  status: z.string().optional(),
  code: z.string().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const body = patchSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "catalog.classifications.manage",
      },
      "catalog.classifications.manage",
      (tx, txContext) => updateClassification(tx, txContext, id, body),
    );
    return jsonOk(payload, requestId);
  });
}
