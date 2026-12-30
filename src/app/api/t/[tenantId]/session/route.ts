import { requireDeclaredTenant, requireSession } from "@/core/auth/request-session";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { isUuid } from "@/core/ids";
import { AppError } from "@/core/http/errors";
import { readShellSession } from "@/core/session/read-shell";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    if (!isUuid(tenantId)) {
      throw new AppError(400, "bad_request", "Falta la empresa.");
    }
    const { sessionId, session } = await requireSession(request);
    requireDeclaredTenant(session, tenantId);
    const payload = await readShellSession({
      context: {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.session.use",
      },
      sessionId,
      session,
    });
    return jsonOk(payload, requestId);
  });
}
