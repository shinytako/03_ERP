import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { listModules, updateModule } from "@/core/master/modules";
import { seedCatalogClassifications } from "@/modules/catalog/services/classifications";
import { seedCatalogUnits } from "@/modules/catalog/services/units";
import { seedMovementReasons } from "@/modules/inventory/services/reasons";

const patchSchema = z.object({
  moduleKey: z.string(),
  status: z.enum(["activo", "inactivo"]),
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
        permission: "core.modules.manage",
      },
      "core.modules.manage",
      (tx, txContext) => listModules(tx, txContext),
    );
    return jsonOk(payload, requestId);
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const body = patchSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.modules.manage",
      },
      "core.modules.manage",
      async (tx, txContext) => {
        const result = await updateModule(tx, txContext, body);
        if (body.moduleKey === "catalog" && body.status === "activo") {
          await seedCatalogUnits(tx, txContext);
          await seedCatalogClassifications(tx, txContext);
        }
        if (body.moduleKey === "inventory" && body.status === "activo") {
          await seedMovementReasons(tx, txContext);
        }
        return result;
      },
    );
    return jsonOk(payload, requestId);
  });
}
