import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  LOGIN_CSRF_COOKIE,
  LOGIN_CSRF_HEADER,
  NONCE_HEADER,
  REQUEST_ID_HEADER,
  cookieBase,
  isValidLoginCsrfToken,
  issueLoginCsrfToken,
} from "@/core/auth/csrf";
import { allowLoginGet } from "@/core/auth/login-rate-limit";
import { applySecurityHeaders } from "@/core/security/headers";

function clientIp(request: NextRequest): string {
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function proxy(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV !== "production";
  const pathname = request.nextUrl.pathname;

  if (pathname === "/login" && request.method === "GET") {
    if (!allowLoginGet(clientIp(request))) {
      const limited = new NextResponse("Demasiados intentos. Espera un momento.", {
        status: 429,
      });
      applySecurityHeaders(limited.headers, nonce, requestId, isDev);
      return limited;
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);
  requestHeaders.set(NONCE_HEADER, nonce);
  requestHeaders.delete(LOGIN_CSRF_HEADER);

  let loginToken: string | undefined;
  let setLoginCookie = false;
  if (pathname === "/login" && request.method === "GET") {
    const existing = request.cookies.get(LOGIN_CSRF_COOKIE)?.value;
    if (existing && isValidLoginCsrfToken(existing)) {
      loginToken = existing;
    } else {
      loginToken = issueLoginCsrfToken();
      setLoginCookie = true;
    }
    requestHeaders.set(LOGIN_CSRF_HEADER, loginToken);
  }

  const csp = applyAndCaptureCsp(nonce, isDev);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  applySecurityHeaders(response.headers, nonce, requestId, isDev);

  if (setLoginCookie && loginToken) {
    response.cookies.set(LOGIN_CSRF_COOKIE, loginToken, cookieBase());
  }

  return response;
}

function applyAndCaptureCsp(nonce: string, isDev: boolean): string {
  const headers = new Headers();
  applySecurityHeaders(headers, nonce, "tmp", isDev);
  return headers.get("Content-Security-Policy") ?? "";
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)",
  ],
};
