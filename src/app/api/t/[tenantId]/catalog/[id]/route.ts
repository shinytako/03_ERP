import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import {
  correctConfirmedItem,
  getItem,
  patchPermissionForStatus,
  updateDraftItem,
} from "@/modules/catalog/services/items";

const patchSchema = z.object({
  sku: z.string().optional(),
  name: z.string().optional(),
  itemType: z.string().optional(),
  unitId: z.string().uuid().optional(),
  lotTracked: z.boolean().optional(),
  classificationId: z.string().uuid().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "catalog.items.read",
      },
      "catalog.items.read",
      (tx, txContext) => getItem(tx, txContext, id),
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
    const body = patchSchema.parse(await request.json());
    const current = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "catalog.items.read",
      },
      "catalog.items.read",
      (tx, txContext) => getItem(tx, txContext, id),
    );
    const permission = patchPermissionForStatus(current.status);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission,
      },
      permission,
      (tx, txContext) =>
        current.status === "borrador"
          ? updateDraftItem(tx, txContext, id, body)
          : correctConfirmedItem(tx, txContext, id, body),
    );
    return jsonOk(payload, requestId);
  });
}
