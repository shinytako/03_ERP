import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { listOriginFolios } from "@/modules/inventory/services/origin-folios";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const url = new URL(request.url);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "inventory.movements.draft",
      },
      "inventory.movements.draft",
      (tx, txContext) =>
        listOriginFolios(tx, txContext, {
          originType: url.searchParams.get("originType") ?? "",
          limit: parseLimit(url),
          cursor: parseCursor(url),
        }),
    );
    return jsonOk(payload, requestId);
  });
}
