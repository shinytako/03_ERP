import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { getWarehouse, updateWarehouse } from "@/modules/inventory/services/warehouses";

const idSchema = z.string().uuid();
const patchSchema = z.object({
  code: z.string().optional(),
  name: z.string().optional(),
  status: z.string().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const warehouseId = idSchema.parse(id);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "inventory.warehouses.read",
      },
      "inventory.warehouses.read",
      (tx, txContext) => getWarehouse(tx, txContext, warehouseId),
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
    const warehouseId = idSchema.parse(id);
    const body = patchSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "inventory.warehouses.manage",
      },
      "inventory.warehouses.manage",
      (tx, txContext) => updateWarehouse(tx, txContext, warehouseId, body),
    );
    return jsonOk(payload, requestId);
  });
}
