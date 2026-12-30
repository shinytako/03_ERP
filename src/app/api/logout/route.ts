import { requireSession, requireSessionCsrf } from "@/core/auth/request-session";
import { clearSessionCookieHeader, destroySession } from "@/core/auth/session";
import { handleRoute, jsonOk, requireMutationOrigin } from "@/core/http/handler";

export async function POST(request: Request) {
  return handleRoute(request, async (requestId) => {
    requireMutationOrigin(request);
    const { sessionId, session } = await requireSession(request);
    requireSessionCsrf(request, session);
    await destroySession(sessionId, session.userId);
    const headers = new Headers();
    headers.append("Set-Cookie", clearSessionCookieHeader());
    return jsonOk({ ok: true }, requestId, headers);
  });
}
