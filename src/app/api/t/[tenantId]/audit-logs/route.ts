import { runInTenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { isUuid } from "@/core/ids";
import { listAuditLogs } from "@/core/master/audit";

function optionalIso(url: URL, name: string): string | undefined {
  const value = url.searchParams.get(name);
  if (!value) {
    return undefined;
  }
  if (Number.isNaN(Date.parse(value))) {
    throw new AppError(400, "bad_request", "La fecha del filtro no es válida.");
  }
  return value;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const url = new URL(request.url);
    const actorUserId = url.searchParams.get("actorUserId") ?? undefined;
    if (actorUserId && !isUuid(actorUserId)) {
      throw new AppError(400, "bad_request", "El usuario del filtro no es válido.");
    }
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.audit.read",
      },
      "core.audit.read",
      (tx, txContext) =>
        listAuditLogs(tx, txContext, {
          limit: parseLimit(url),
          cursor: parseCursor(url),
          from: optionalIso(url, "from"),
          to: optionalIso(url, "to"),
          actorUserId,
          entity: url.searchParams.get("entity") ?? undefined,
          action: url.searchParams.get("action") ?? undefined,
        }),
    );
    return jsonOk(payload, requestId);
  });
}
