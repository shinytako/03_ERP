import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { listDetailedKardex, listSimpleKardex } from "@/modules/inventory/services/kardex";

const filtersSchema = z.object({
  warehouseId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  lotCode: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const url = new URL(request.url);
    const view = url.searchParams.get("view");
    if (view !== "simple" && view !== "detallada") {
      throw new AppError(400, "bad_request", "Elige la vista simple o detallada.");
    }
    const read = (key: string) => url.searchParams.get(key) || undefined;
    const filters = {
      ...filtersSchema.parse({
        warehouseId: read("warehouseId"),
        productId: read("productId"),
        lotCode: read("lotCode"),
        from: read("from"),
        to: read("to"),
      }),
      limit: parseLimit(url),
      // La vista simple pagina por almacén, producto y lote; su cursor lo valida el servicio.
      cursor: view === "simple" ? read("cursor") : parseCursor(url),
    };
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "inventory.kardex.read",
      },
      "inventory.kardex.read",
      async (tx, txContext) =>
        view === "simple"
          ? { view, ...(await listSimpleKardex(tx, txContext, filters)) }
          : { view, ...(await listDetailedKardex(tx, txContext, filters)) },
    );
    return jsonOk(payload, requestId);
  });
}
