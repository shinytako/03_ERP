import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { getDaysReview, markDaysReviewed } from "@/modules/field-service/services/days-review";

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
        permission: "field_service.days.review",
      },
      "field_service.days.review",
      (tx, txContext) => getDaysReview(tx, txContext, { limit: parseLimit(url), cursor: parseCursor(url) }),
    );
    return jsonOk(payload, requestId);
  });
}

/** El aviso es de toda la empresa: no exige sucursal (SPEC §3.8). */
export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "field_service.days.review",
      },
      "field_service.days.review",
      (tx, txContext) => markDaysReviewed(tx, txContext),
    );
    return jsonOk(payload, requestId);
  });
}
