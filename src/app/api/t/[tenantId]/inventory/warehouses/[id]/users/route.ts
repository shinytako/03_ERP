import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { assignWarehouseUsers } from "@/modules/inventory/services/warehouses";

const idSchema = z.string().uuid();
const bodySchema = z.object({ userIds: z.array(z.string().uuid()) });

export async function PUT(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const warehouseId = idSchema.parse(id);
    const body = bodySchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "inventory.warehouses.manage",
      },
      "inventory.warehouses.manage",
      (tx, txContext) => assignWarehouseUsers(tx, txContext, warehouseId, body.userIds),
    );
    return jsonOk(payload, requestId);
  });
}
