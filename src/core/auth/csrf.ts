import { createHmac, timingSafeEqual } from "node:crypto";
import { loginCsrfSecret } from "../env.ts";

export const LOGIN_CSRF_COOKIE = "__Host-erp_login_csrf";
export const SESSION_COOKIE = "__Host-erp_session";
export const LOGIN_CSRF_HEADER = "x-login-csrf-token";
export const REQUEST_ID_HEADER = "x-request-id";
export const NONCE_HEADER = "x-nonce";

const LOGIN_CSRF_TTL_MS = 10 * 60 * 1000;

function sign(payload: string): string {
  return createHmac("sha256", loginCsrfSecret()).update(payload).digest("base64url");
}

export function issueLoginCsrfToken(now = Date.now()): string {
  const nonce = crypto.randomUUID();
  const expires = String(now + LOGIN_CSRF_TTL_MS);
  const payload = `${nonce}.${expires}`;
  return `${payload}.${sign(payload)}`;
}

export function isValidLoginCsrfToken(token: string | undefined, now = Date.now()): boolean {
  if (!token) {
    return false;
  }
  const parts = token.split(".");
  if (parts.length !== 3) {
    return false;
  }
  const [nonce, expires, mac] = parts;
  if (!nonce || !expires || !mac) {
    return false;
  }
  const expiry = Number(expires);
  if (!Number.isFinite(expiry) || expiry < now) {
    return false;
  }
  const expected = sign(`${nonce}.${expires}`);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function cookieBase() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    path: "/",
  };
}
