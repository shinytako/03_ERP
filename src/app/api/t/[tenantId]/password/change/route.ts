import { z } from "zod";
import { changeOwnPassword } from "@/core/auth/password-change";
import { requireDeclaredTenant, requireSession, requireSessionCsrf } from "@/core/auth/request-session";
import { handleRoute, jsonOk, requireMutationOrigin } from "@/core/http/handler";
import { AppError } from "@/core/http/errors";
import { isUuid } from "@/core/ids";

const bodySchema = z.object({
  current: z.string(),
  next: z.string(),
  confirm: z.string(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    requireMutationOrigin(request);
    const { tenantId } = await context.params;
    if (!isUuid(tenantId)) {
      throw new AppError(400, "bad_request", "Falta la empresa.");
    }
    const { sessionId, session } = await requireSession(request);
    requireDeclaredTenant(session, tenantId);
    requireSessionCsrf(request, session);
    const body = bodySchema.parse(await request.json());
    const result = await changeOwnPassword({
      context: {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.session.use",
      },
      sessionId,
      session,
      current: body.current,
      next: body.next,
      confirm: body.confirm,
    });
    return jsonOk({ ok: true, csrfToken: result.csrfToken }, requestId);
  });
}
