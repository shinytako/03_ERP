import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { createBranch, listBranches } from "@/core/master/branches";

const createSchema = z.object({
  code: z.string(),
  name: z.string(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session, branchId } = await readTenantRequest(request, tenantId, {
      requireBranch: true,
    });
    const url = new URL(request.url);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "core.branches.manage",
      },
      "core.branches.manage",
      (tx, txContext) =>
        listBranches(tx, txContext, { limit: parseLimit(url), cursor: parseCursor(url) }),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session, branchId } = await readTenantRequest(request, tenantId, {
      mutation: true,
      requireBranch: true,
    });
    const body = createSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "core.branches.manage",
      },
      "core.branches.manage",
      (tx, txContext) => createBranch(tx, txContext, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
