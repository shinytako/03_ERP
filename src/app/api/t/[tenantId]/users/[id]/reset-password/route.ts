import { z } from "zod";
import { destroyUserSessions } from "@/core/auth/session";
import { runInTenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { isUuid } from "@/core/ids";
import { resetUserPassword } from "@/core/master/users";

const bodySchema = z.object({}).strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    if (!isUuid(id)) {
      throw new AppError(400, "bad_request", "Falta la cuenta.");
    }
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    bodySchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.users.reset_password",
      },
      "core.users.reset_password",
      (tx, txContext) => resetUserPassword(tx, txContext, id),
    );
    await destroyUserSessions(id);
    return jsonOk(payload, requestId);
  });
}
