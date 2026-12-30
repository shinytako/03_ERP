import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { createClassification, listClassifications } from "@/modules/catalog/services/classifications";

const createSchema = z.object({
  code: z.string(),
  name: z.string(),
  manufacturable: z.boolean(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "catalog.items.read",
      },
      "catalog.items.read",
      (tx, txContext) => listClassifications(tx, txContext),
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
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const body = createSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "catalog.classifications.manage",
      },
      "catalog.classifications.manage",
      (tx, txContext) => createClassification(tx, txContext, body),
    );
    return jsonOk(payload, requestId);
  });
}
