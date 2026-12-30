import { sql } from "drizzle-orm";
import { recordPlatformAudit } from "../audit/platform.ts";
import { appDb } from "../db/client.ts";
import { AppError } from "../http/errors.ts";
import { isValidRfc, normalizeLogin, normalizeRfc } from "../identity/normalize.ts";
import { dummyVerify, verifyPassword } from "./password.ts";
import { valkey } from "./valkey.ts";

const FAIL_LIMIT = 5;
const LOCK_SECONDS = 15 * 60;

type LookupRow = {
  id: string;
  tenant_id: string;
  password_hash: string;
  status: string;
  tenant_status: string;
  must_change_password: boolean;
  temporary_expired: boolean;
};

function failKey(origin: string, rfc: string, login: string): string {
  return `login_fail:${origin}:${rfc}:${login}`;
}

function lockKey(origin: string, rfc: string, login: string): string {
  return `login_lock:${origin}:${rfc}:${login}`;
}

export async function loginWithPassword(input: {
  rfc: string;
  login: string;
  password: string;
  originIp: string;
}): Promise<{
  userId: string;
  tenantId: string;
  mustChangePassword: boolean;
  branchId: string | null;
}> {
  const rfc = normalizeRfc(input.rfc);
  const login = normalizeLogin(input.login);
  const redis = valkey();
  const locked = await redis.get(lockKey(input.originIp, rfc, login));
  if (locked) {
    throw new AppError(429, "rate_limited", "Demasiados intentos. Espera unos minutos.");
  }

  const generic = new AppError(401, "unauthenticated", "RFC, usuario o contraseña incorrectos.");

  if (!isValidRfc(rfc) || !login || !input.password) {
    await dummyVerify(input.password || "missing");
    await registerFailure(input.originIp, rfc, login);
    throw generic;
  }

  const rows = await appDb().execute<LookupRow>(
    sql`select * from auth_login_lookup(${rfc}, ${login})`,
  );
  const row = rows[0];
  if (!row) {
    await dummyVerify(input.password);
    await registerFailure(input.originIp, rfc, login);
    await recordPlatformAudit({
      action: "login_failed",
      login,
      metadata: { origin: input.originIp },
    });
    throw generic;
  }

  const passwordOk = await verifyPassword(row.password_hash, input.password);
  if (
    !passwordOk ||
    row.status !== "activo" ||
    row.tenant_status === "suspendida" ||
    row.temporary_expired
  ) {
    await registerFailure(input.originIp, rfc, login);
    await recordPlatformAudit({
      action: row.temporary_expired ? "login_temporary_expired" : "login_failed",
      tenantId: row.tenant_id,
      login,
      metadata: { origin: input.originIp },
    });
    throw generic;
  }

  await redis.del(failKey(input.originIp, rfc, login));
  await recordPlatformAudit({
    action: "login_succeeded",
    tenantId: row.tenant_id,
    login,
    metadata: { origin: input.originIp },
  });

  return {
    userId: row.id,
    tenantId: row.tenant_id,
    mustChangePassword: row.must_change_password,
    branchId: null,
  };
}

async function registerFailure(origin: string, rfc: string, login: string): Promise<void> {
  const redis = valkey();
  const key = failKey(origin, rfc, login);
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, LOCK_SECONDS);
  }
  if (count >= FAIL_LIMIT) {
    await redis.set(lockKey(origin, rfc, login), "1", "EX", LOCK_SECONDS);
    await recordPlatformAudit({
      action: "login_retained",
      login,
      metadata: { origin, rfc },
    });
  }
}
