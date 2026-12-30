import { NextRequest, NextResponse } from "next/server";

const LOGIN_CSRF_COOKIE = "__Host-login-csrf";

function createNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

function createCsp(nonce: string, isDev: boolean): string {
  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    isDev ? "'unsafe-eval'" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    `style-src-elem 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

function readOrCreateLoginCsrf(request: NextRequest): string {
  const existing = request.cookies.get(LOGIN_CSRF_COOKIE)?.value;
  if (existing && existing.length >= 16) {
    return existing;
  }
  return Buffer.from(crypto.randomUUID()).toString("base64url");
}

export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const requestId = crypto.randomUUID();
  const isDev = process.env.NODE_ENV === "development";
  const csp = createCsp(nonce, isDev);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("x-request-id");
  requestHeaders.delete("x-login-csrf-token");
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-request-id", requestId);
  requestHeaders.set("Content-Security-Policy", csp);

  let loginCsrf: string | undefined;
  if (request.nextUrl.pathname === "/login") {
    loginCsrf = readOrCreateLoginCsrf(request);
    requestHeaders.set("x-login-csrf-token", loginCsrf);
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("x-request-id", requestId);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Frame-Options", "DENY");

  if (loginCsrf) {
    response.cookies.set({
      name: LOGIN_CSRF_COOKIE,
      value: loginCsrf,
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
    });
  }

  return response;
}

export const config = {
  matcher: [
    {
      source:
        "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
