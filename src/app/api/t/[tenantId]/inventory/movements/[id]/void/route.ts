import { z } from "zod";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { voidMovement } from "@/modules/inventory/services/movements";

const idSchema = z.string().uuid();
const bodySchema = z.strictObject({
  clientOperationId: z.string().uuid(),
  reason: z.string(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session, branchId } = await readTenantRequest(request, tenantId, {
      mutation: true,
      requireBranch: true,
    });
    const movementId = idSchema.parse(id);
    const body = bodySchema.parse(await request.json());
    const payload = await runIdempotentTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "inventory.movements.void",
      },
      "inventory.movements.void",
      {
        clientOperationId: body.clientOperationId,
        payload: { movementId, action: "void", branchId, reason: body.reason },
        execute: (tx, txContext) => voidMovement(tx, txContext, movementId, body.reason),
      },
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
