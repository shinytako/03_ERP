import { AppError } from "../http/errors.ts";
import { SESSION_COOKIE, readCookie, readSession, type SessionRecord } from "./session.ts";

export async function requireSession(request: Request): Promise<{
  sessionId: string;
  session: SessionRecord;
}> {
  const sessionId = readCookie(request, SESSION_COOKIE);
  const session = await readSession(sessionId);
  if (!sessionId || !session) {
    throw new AppError(401, "unauthenticated", "Debes iniciar sesión.");
  }
  return { sessionId, session };
}

export function requireSessionCsrf(request: Request, session: SessionRecord): void {
  const token = request.headers.get("x-csrf-token");
  if (!token || token !== session.csrfToken) {
    throw new AppError(403, "forbidden", "La petición no es válida.");
  }
}

export function requireDeclaredTenant(session: SessionRecord, tenantId: string): void {
  if (session.tenantId !== tenantId) {
    throw new AppError(403, "forbidden", "No tienes permiso.");
  }
}
