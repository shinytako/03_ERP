import { sql } from "drizzle-orm";
import { AuditService } from "../audit/record.ts";
import { appDb } from "../db/client.ts";
import {
  applyTenantGuards,
  runInTenantTx,
  type RunOptions,
  type TenantContext,
  type TenantTx,
} from "../db/tx.ts";
import { AppError } from "../http/errors.ts";
import { isUuid, uuidv7 } from "../ids.ts";
import { forRequest } from "../log/logger.ts";
import { payloadHash } from "./canonical.ts";

const SHORT_LEASE_SQL = "30 seconds";
const IMPORT_LEASE_SQL = "5 minutes";

export type IdempotencyLease = "short" | "import";

function leaseSql(lease: IdempotencyLease | undefined): string {
  return lease === "import" ? IMPORT_LEASE_SQL : SHORT_LEASE_SQL;
}

type KeyRow = {
  tenant_id: string;
  user_id: string;
  client_operation_id: string;
  payload_hash: string;
  status: string;
  attempt_id: string;
  lease_until: string | Date;
  response: unknown;
};

type Reservation =
  | { kind: "owned"; attemptId: string }
  | { kind: "replay"; response: unknown }
  | { kind: "in_progress" }
  | { kind: "conflict" };

function conflictError(): AppError {
  return new AppError(
    409,
    "idempotency_conflict",
    "La operación no coincide con el intento original.",
  );
}

function inProgressError(): AppError {
  return new AppError(
    409,
    "idempotency_in_progress",
    "La operación sigue en curso. Reintenta en un momento.",
    { "Retry-After": "1" },
  );
}

async function releaseReservation(
  context: TenantContext,
  permission: string,
  clientOperationId: string,
  attemptId: string,
  options: RunOptions,
): Promise<void> {
  await appDb().transaction(async (tx) => {
    await applyTenantGuards(tx, context, permission, options);
    await tx.execute(sql`
      update idempotency_keys
      set lease_until = now()
      where tenant_id = ${context.tenantId}::uuid
        and client_operation_id = ${clientOperationId}::uuid
        and status = 'in_progress'
        and attempt_id = ${attemptId}::uuid
    `);
  });
}

async function reserveKey(
  context: TenantContext,
  permission: string,
  clientOperationId: string,
  hash: string,
  options: RunOptions,
  lease: IdempotencyLease | undefined,
): Promise<Reservation> {
  return appDb().transaction(async (tx) => {
    await applyTenantGuards(tx, context, permission, options);
    const attemptId = uuidv7();
    const leaseInterval = leaseSql(lease);
    const inserted = await tx.execute<KeyRow>(sql`
      insert into idempotency_keys (
        tenant_id, user_id, client_operation_id, payload_hash, status,
        attempt_id, lease_until, response, created_at, completed_at
      ) values (
        ${context.tenantId}::uuid,
        ${context.userId}::uuid,
        ${clientOperationId}::uuid,
        ${hash},
        'in_progress',
        ${attemptId}::uuid,
        now() + ${leaseInterval}::interval,
        null,
        now(),
        null
      )
      on conflict (tenant_id, client_operation_id) do nothing
      returning tenant_id, user_id, client_operation_id, payload_hash, status,
                attempt_id, lease_until, response
    `);
    if (inserted[0]) {
      return { kind: "owned", attemptId };
    }

    const existingRows = await tx.execute<KeyRow>(sql`
      select tenant_id, user_id, client_operation_id, payload_hash, status,
             attempt_id, lease_until, response
      from idempotency_keys
      where tenant_id = ${context.tenantId}::uuid
        and client_operation_id = ${clientOperationId}::uuid
    `);
    const existing = existingRows[0];
    if (!existing) {
      throw new AppError(500, "internal", "No se pudo reservar la operación.");
    }

    if (existing.user_id !== context.userId || existing.payload_hash !== hash) {
      await AuditService.record(tx, context, {
        action: "idempotency_conflict",
        entity: "idempotency_keys",
        entityId: clientOperationId,
        reason:
          existing.user_id !== context.userId
            ? "El identificador pertenece a otro usuario."
            : "El contenido no coincide con el intento original.",
        metadata: { clientOperationId },
      });
      return { kind: "conflict" };
    }

    if (existing.status === "completed") {
      return { kind: "replay", response: existing.response };
    }

    const taken = await tx.execute<KeyRow>(sql`
      update idempotency_keys
      set attempt_id = ${attemptId}::uuid,
          lease_until =         now() + ${leaseInterval}::interval
      where tenant_id = ${context.tenantId}::uuid
        and client_operation_id = ${clientOperationId}::uuid
        and status = 'in_progress'
        and lease_until <= now()
      returning tenant_id, user_id, client_operation_id, payload_hash, status,
                attempt_id, lease_until, response
    `);
    if (taken[0]) {
      return { kind: "owned", attemptId };
    }

    const again = await tx.execute<KeyRow>(sql`
      select status, response, user_id, payload_hash
      from idempotency_keys
      where tenant_id = ${context.tenantId}::uuid
        and client_operation_id = ${clientOperationId}::uuid
    `);
    const current = again[0];
    if (current?.status === "completed" && current.user_id === context.userId && current.payload_hash === hash) {
      return { kind: "replay", response: current.response };
    }
    return { kind: "in_progress" };
  });
}

export async function runIdempotentTenantTx<T, P = undefined>(
  context: TenantContext,
  permission: string,
  input: {
    clientOperationId: string;
    payload: unknown;
    payloadHash?: string;
    lease?: IdempotencyLease;
    prepare?: () => Promise<P>;
    execute: (tx: TenantTx, context: TenantContext, prepared?: P) => Promise<T>;
  },
  options: RunOptions = {},
): Promise<T> {
  if (!permission) {
    throw new AppError(500, "internal", "Falta el permiso de la acción.");
  }
  if (!isUuid(input.clientOperationId)) {
    throw new AppError(400, "bad_request", "Falta el identificador de la operación.");
  }

  const hash = input.payloadHash ?? payloadHash(input.payload);
  const reservation = await reserveKey(
    context,
    permission,
    input.clientOperationId,
    hash,
    options,
    input.lease,
  );

  if (reservation.kind === "replay") {
    forRequest(context.requestId).info(
      {
        client_operation_id: input.clientOperationId,
        tenant_id: context.tenantId,
        user_id: context.userId,
      },
      "idempotent_retry",
    );
    return reservation.response as T;
  }
  if (reservation.kind === "conflict") {
    throw conflictError();
  }
  if (reservation.kind === "in_progress") {
    throw inProgressError();
  }

  const attemptId = reservation.attemptId;
  let prepared: P | undefined;
  if (input.prepare) {
    try {
      prepared = await input.prepare();
    } catch (error) {
      await releaseReservation(context, permission, input.clientOperationId, attemptId, options);
      throw error;
    }
  }

  try {
    return await runInTenantTx(
      context,
      permission,
      async (tx, txContext) => {
        const result = await input.execute(tx, txContext, prepared);
        const completed = await tx.execute<{ client_operation_id: string }>(sql`
          update idempotency_keys
          set status = 'completed',
              response = ${JSON.stringify(result)}::jsonb,
              completed_at = now()
          where tenant_id = ${context.tenantId}::uuid
            and client_operation_id = ${input.clientOperationId}::uuid
            and status = 'in_progress'
            and attempt_id = ${attemptId}::uuid
          returning client_operation_id
        `);
        if (!completed[0]) {
          throw new AppError(
            409,
            "idempotency_conflict",
            "El intento ya no es el vigente.",
          );
        }
        return result;
      },
      options,
    );
  } catch (error) {
    await releaseReservation(context, permission, input.clientOperationId, attemptId, options);
    throw error;
  }
}
