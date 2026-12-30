import { handleRoute } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { AppError } from "@/core/http/errors";
import { officialTemplate } from "@/core/import/templates";
import { runInTenantTx } from "@/core/db/tx";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const moduleKey = new URL(request.url).searchParams.get("moduleKey") ?? "";
    const permission =
      moduleKey === "partners"
        ? "partners.parties.import"
        : moduleKey === "catalog"
          ? "catalog.items.import"
          : null;
    if (!permission || (moduleKey !== "partners" && moduleKey !== "catalog")) {
      throw new AppError(400, "bad_request", "El módulo de importación no es válido.");
    }
    await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission,
      },
      permission,
      async () => undefined,
    );
    const template = officialTemplate(moduleKey);
    return new Response(new Uint8Array(template.bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${template.fileName}"`,
        "X-Request-Id": requestId,
      },
    });
  });
}
