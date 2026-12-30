import { z } from "zod";
import { isValidLoginCsrfToken, LOGIN_CSRF_COOKIE } from "@/core/auth/csrf";
import { loginWithPassword } from "@/core/auth/login";
import {
  clearLoginCsrfCookieHeader,
  createSession,
  readCookie,
  sessionCookieHeader,
} from "@/core/auth/session";
import { handleRoute, jsonOk, requireMutationOrigin } from "@/core/http/handler";
import { AppError, clientIp } from "@/core/http/errors";

const bodySchema = z.object({
  rfc: z.string(),
  login: z.string(),
  password: z.string(),
  csrf: z.string(),
});

export async function POST(request: Request) {
  return handleRoute(request, async (requestId) => {
    requireMutationOrigin(request);
    const cookieToken = readCookie(request, LOGIN_CSRF_COOKIE);
    const body = bodySchema.parse(await request.json());
    if (
      !cookieToken ||
      cookieToken !== body.csrf ||
      !isValidLoginCsrfToken(cookieToken) ||
      !isValidLoginCsrfToken(body.csrf)
    ) {
      throw new AppError(403, "forbidden", "La petición no es válida.");
    }

    const result = await loginWithPassword({
      rfc: body.rfc,
      login: body.login,
      password: body.password,
      originIp: clientIp(request),
    });
    const created = await createSession({
      userId: result.userId,
      tenantId: result.tenantId,
      branchId: result.branchId,
    });

    const headers = new Headers();
    headers.append("Set-Cookie", sessionCookieHeader(created.sessionId));
    headers.append("Set-Cookie", clearLoginCsrfCookieHeader());
    return jsonOk(
      {
        tenantId: result.tenantId,
        mustChangePassword: result.mustChangePassword,
        csrfToken: created.record.csrfToken,
      },
      requestId,
      headers,
    );
  });
}
