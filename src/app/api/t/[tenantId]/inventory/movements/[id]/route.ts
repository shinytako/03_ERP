import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { movementSchema } from "@/modules/inventory/movement-schema";
import { getMovement, updateDraftMovement } from "@/modules/inventory/services/movements";

const idSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const movementId = idSchema.parse(id);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "inventory.movements.read",
      },
      "inventory.movements.read",
      (tx, txContext) => getMovement(tx, txContext, movementId),
    );
    return jsonOk(payload, requestId);
  });
}

/** Guarda el borrador completo: encabezado y partidas. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const movementId = idSchema.parse(id);
    const body = movementSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "inventory.movements.draft",
      },
      "inventory.movements.draft",
      (tx, txContext) => updateDraftMovement(tx, txContext, movementId, body),
    );
    return jsonOk(payload, requestId);
  });
}
