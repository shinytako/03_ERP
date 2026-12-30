import { SESSION_COOKIE, cookieBase } from "./csrf.ts";
import { valkey } from "./valkey.ts";
import { uuidv7 } from "../ids.ts";

export type SessionRecord = {
  userId: string;
  tenantId: string;
  branchId: string | null;
  csrfToken: string;
  createdAt: number;
  lastSeenAt: number;
};

const IDLE_MS = 12 * 60 * 60 * 1000;
const ABSOLUTE_MS = 24 * 60 * 60 * 1000;

function sessionKey(sessionId: string): string {
  return `session:${sessionId}`;
}

function userSessionsKey(userId: string): string {
  return `user_sessions:${userId}`;
}

export function newCsrfToken(): string {
  return crypto.randomUUID();
}

export async function createSession(input: {
  userId: string;
  tenantId: string;
  branchId: string | null;
}): Promise<{ sessionId: string; record: SessionRecord }> {
  const sessionId = uuidv7();
  const now = Date.now();
  const record: SessionRecord = {
    userId: input.userId,
    tenantId: input.tenantId,
    branchId: input.branchId,
    csrfToken: newCsrfToken(),
    createdAt: now,
    lastSeenAt: now,
  };
  const redis = valkey();
  await redis.set(sessionKey(sessionId), JSON.stringify(record), "PX", IDLE_MS);
  await redis.sadd(userSessionsKey(input.userId), sessionId);
  return { sessionId, record };
}

export async function readSession(sessionId: string | undefined): Promise<SessionRecord | null> {
  if (!sessionId) {
    return null;
  }
  const redis = valkey();
  const raw = await redis.get(sessionKey(sessionId));
  if (!raw) {
    return null;
  }
  const record = JSON.parse(raw) as SessionRecord;
  const now = Date.now();
  if (now - record.createdAt > ABSOLUTE_MS || now - record.lastSeenAt > IDLE_MS) {
    await destroySession(sessionId, record.userId);
    return null;
  }
  record.lastSeenAt = now;
  const remainingAbsolute = ABSOLUTE_MS - (now - record.createdAt);
  const ttl = Math.max(1, Math.min(IDLE_MS, remainingAbsolute));
  await redis.set(sessionKey(sessionId), JSON.stringify(record), "PX", ttl);
  return record;
}

export async function saveSession(sessionId: string, record: SessionRecord): Promise<void> {
  const now = Date.now();
  record.lastSeenAt = now;
  const remainingAbsolute = ABSOLUTE_MS - (now - record.createdAt);
  const ttl = Math.max(1, Math.min(IDLE_MS, remainingAbsolute));
  await valkey().set(sessionKey(sessionId), JSON.stringify(record), "PX", ttl);
}

export async function destroySession(sessionId: string, userId: string): Promise<void> {
  const redis = valkey();
  await redis.del(sessionKey(sessionId));
  await redis.srem(userSessionsKey(userId), sessionId);
}

export async function destroyUserSessions(userId: string, keepSessionId?: string): Promise<void> {
  const redis = valkey();
  const ids = await redis.smembers(userSessionsKey(userId));
  for (const id of ids) {
    if (keepSessionId && id === keepSessionId) {
      continue;
    }
    await redis.del(sessionKey(id));
    await redis.srem(userSessionsKey(userId), id);
  }
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) {
    return undefined;
  }
  for (const part of header.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === name) {
      return rest.join("=");
    }
  }
  return undefined;
}

export function sessionCookieHeader(sessionId: string): string {
  const parts = [
    `${SESSION_COOKIE}=${sessionId}`,
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${Math.floor(ABSOLUTE_MS / 1000)}`,
  ];
  return parts.join("; ");
}

export function clearSessionCookieHeader(): string {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export function clearLoginCsrfCookieHeader(): string {
  return `__Host-erp_login_csrf=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export { SESSION_COOKIE, cookieBase };
