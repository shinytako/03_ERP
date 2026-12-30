import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { getParty, updateDraftParty } from "@/modules/partners/services/parties";

const patchSchema = z.object({
  displayName: z.string().optional(),
  personType: z.string().optional(),
  rfc: z.string().nullable().optional(),
  genericOrigin: z.string().nullable().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "partners.parties.read",
      },
      "partners.parties.read",
      (tx, txContext) => getParty(tx, txContext, id),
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
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const body = patchSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "partners.parties.draft",
      },
      "partners.parties.draft",
      (tx, txContext) => updateDraftParty(tx, txContext, id, body),
    );
    return jsonOk(payload, requestId);
  });
}
