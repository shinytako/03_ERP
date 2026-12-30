import { z } from "zod";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { confirmMovement } from "@/modules/inventory/services/movements";

const idSchema = z.string().uuid();
const bodySchema = z.strictObject({ clientOperationId: z.string().uuid() });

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
        permission: "inventory.movements.confirm",
      },
      "inventory.movements.confirm",
      {
        clientOperationId: body.clientOperationId,
        payload: { movementId, action: "confirm", branchId },
        execute: (tx, txContext) => confirmMovement(tx, txContext, movementId),
      },
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
