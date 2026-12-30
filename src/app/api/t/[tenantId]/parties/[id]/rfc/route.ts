import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { correctConfirmedRfc } from "@/modules/partners/services/parties";

const bodySchema = z.object({
  rfc: z.string(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const body = bodySchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "partners.parties.edit",
      },
      "partners.parties.edit",
      (tx, txContext) => correctConfirmedRfc(tx, txContext, id, body.rfc),
    );
    return jsonOk(payload, requestId);
  });
}
