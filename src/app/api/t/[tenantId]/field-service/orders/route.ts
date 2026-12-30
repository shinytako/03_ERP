import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { orderSchema } from "@/modules/field-service/schemas";
import { runOrderRead } from "@/modules/field-service/services/access";
import { createOrder, listOrders } from "@/modules/field-service/services/orders";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const url = new URL(request.url);
    const payload = await runOrderRead(
      { requestId, userId: session.userId, tenantId: session.tenantId },
      (tx, txContext) => listOrders(tx, txContext, { limit: parseLimit(url), cursor: parseCursor(url) }),
    );
    return jsonOk(payload, requestId);
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session, branchId } = await readTenantRequest(request, tenantId, {
      mutation: true,
      requireBranch: true,
    });
    const body = orderSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "field_service.orders.draft",
      },
      "field_service.orders.draft",
      (tx, txContext) => createOrder(tx, txContext, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
