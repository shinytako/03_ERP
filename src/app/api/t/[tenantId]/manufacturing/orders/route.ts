import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { orderSchema } from "@/modules/manufacturing/schemas";
import { createOrder, listOrders } from "@/modules/manufacturing/services/orders";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const url = new URL(request.url);
    const page = { limit: parseLimit(url), cursor: parseCursor(url) };
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "manufacturing.orders.read",
      },
      "manufacturing.orders.read",
      (tx, txContext) => listOrders(tx, txContext, page),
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
        permission: "manufacturing.orders.draft",
      },
      "manufacturing.orders.draft",
      (tx, txContext) => createOrder(tx, txContext, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
