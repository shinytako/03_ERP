import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { reconciliationSchema } from "@/modules/field-service/schemas";
import { listReconciliation } from "@/modules/field-service/services/reconciliation";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const url = new URL(request.url);
    const read = (key: string) => url.searchParams.get(key) || undefined;
    const filters = {
      ...reconciliationSchema.parse({
        from: read("from"),
        to: read("to"),
        branchId: read("branchId"),
        result: read("result"),
      }),
      limit: parseLimit(url),
      cursor: parseCursor(url),
    };
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "field_service.reconciliation.read",
      },
      "field_service.reconciliation.read",
      (tx, txContext) => listReconciliation(tx, txContext, filters),
    );
    return jsonOk(payload, requestId);
  });
}
