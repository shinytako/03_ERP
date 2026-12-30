import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { idSchema } from "@/modules/field-service/schemas";
import { getPartyDays } from "@/modules/field-service/services/party-days";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; partyId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, partyId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const party = idSchema.parse(partyId);
    const url = new URL(request.url);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "field_service.days.read",
      },
      "field_service.days.read",
      (tx, txContext) => getPartyDays(tx, txContext, party, { limit: parseLimit(url), cursor: parseCursor(url) }),
    );
    return jsonOk(payload, requestId);
  });
}
