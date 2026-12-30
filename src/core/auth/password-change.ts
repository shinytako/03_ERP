import { sql } from "drizzle-orm";
import { recordPlatformAudit } from "../audit/platform.ts";
import { runInTenantTx, type TenantContext } from "../db/tx.ts";
import { AppError } from "../http/errors.ts";
import { hashPassword, verifyPassword } from "./password.ts";
import { destroyUserSessions, newCsrfToken, saveSession, type SessionRecord } from "./session.ts";

export async function changeOwnPassword(input: {
  context: TenantContext;
  sessionId: string;
  session: SessionRecord;
  current: string;
  next: string;
  confirm: string;
}): Promise<{ csrfToken: string }> {
  if (input.next !== input.confirm) {
    throw new AppError(400, "bad_request", "La confirmación no coincide.");
  }
  if (input.next.length < 12) {
    throw new AppError(400, "bad_request", "La contraseña debe tener al menos 12 caracteres.");
  }
  if (!input.current) {
    throw new AppError(400, "bad_request", "Debes presentar la contraseña actual.");
  }

  await runInTenantTx(
    input.context,
    "core.session.use",
    async (tx) => {
      const rows = await tx.execute<{ hash: string }>(
        sql`select auth_get_own_credential_hash() as hash`,
      );
      const currentHash = rows[0]?.hash;
      if (!currentHash || !(await verifyPassword(currentHash, input.current))) {
        throw new AppError(403, "forbidden", "La contraseña actual no es correcta.");
      }
      const nextHash = await hashPassword(input.next);
      await tx.execute(sql`select auth_change_own_password(${nextHash})`);
    },
    { allowPasswordChangePending: true },
  );

  await destroyUserSessions(input.session.userId, input.sessionId);
  const csrfToken = newCsrfToken();
  input.session.csrfToken = csrfToken;
  await saveSession(input.sessionId, input.session);
  await recordPlatformAudit({
    action: "password_changed",
    tenantId: input.session.tenantId,
  });
  return { csrfToken };
}
