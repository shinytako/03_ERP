import { z } from "zod";
import { requireDeclaredTenant, requireSession, requireSessionCsrf } from "@/core/auth/request-session";
import { saveSession } from "@/core/auth/session";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk, requireMutationOrigin } from "@/core/http/handler";
import { AppError } from "@/core/http/errors";
import { isUuid } from "@/core/ids";
import { sql } from "drizzle-orm";

const bodySchema = z.object({
  branchId: z.string().uuid(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    requireMutationOrigin(request);
    const { tenantId } = await context.params;
    if (!isUuid(tenantId)) {
      throw new AppError(400, "bad_request", "Falta la empresa.");
    }
    const { sessionId, session } = await requireSession(request);
    requireDeclaredTenant(session, tenantId);
    requireSessionCsrf(request, session);
    const body = bodySchema.parse(await request.json());

    await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId: body.branchId,
        permission: "core.session.use",
      },
      "core.session.use",
      async (tx) => {
        const rows = await tx.execute<{ id: string }>(sql`
          select b.id
          from branches b
          join user_branches ub on ub.branch_id = b.id
          where b.id = ${body.branchId}::uuid
            and ub.user_id = ${session.userId}::uuid
            and b.status = 'activa'
        `);
        if (!rows[0]) {
          throw new AppError(403, "forbidden", "No tienes permiso.");
        }
      },
      { requireBranch: true },
    );

    session.branchId = body.branchId;
    await saveSession(sessionId, session);
    return jsonOk({ branchId: body.branchId }, requestId);
  });
}
