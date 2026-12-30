import { z } from "zod";
import { requireDeclaredTenant, requireSession, requireSessionCsrf } from "@/core/auth/request-session";
import { runInTenantTx } from "@/core/db/tx";
import { createFolioSeries, listFolioSeries } from "@/core/folios/series";
import { requireBranchHeader } from "@/core/http/branch";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk, requireMutationOrigin } from "@/core/http/handler";
import { isUuid } from "@/core/ids";

const createSchema = z.object({
  branchId: z.string().uuid(),
  documentType: z.string(),
  prefix: z.string(),
  padLength: z.number().int(),
});

function parseLimit(url: URL): number {
  const raw = url.searchParams.get("limit");
  if (!raw) {
    return 50;
  }
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError(400, "bad_request", "El límite de la lista no es válido.");
  }
  return limit;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    if (!isUuid(tenantId)) {
      throw new AppError(400, "bad_request", "Falta la empresa.");
    }
    const { session } = await requireSession(request);
    requireDeclaredTenant(session, tenantId);
    const branchId = requireBranchHeader(request);
    const url = new URL(request.url);
    const cursor = url.searchParams.get("cursor") ?? undefined;
    if (cursor && !isUuid(cursor)) {
      throw new AppError(400, "bad_request", "El cursor no es válido.");
    }
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "core.folios.manage",
      },
      "core.folios.manage",
      (tx, txContext) => listFolioSeries(tx, txContext, { limit: parseLimit(url), cursor }),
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
    requireMutationOrigin(request);
    const { tenantId } = await context.params;
    if (!isUuid(tenantId)) {
      throw new AppError(400, "bad_request", "Falta la empresa.");
    }
    const { session } = await requireSession(request);
    requireDeclaredTenant(session, tenantId);
    requireSessionCsrf(request, session);
    const branchId = requireBranchHeader(request);
    const body = createSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "core.folios.manage",
      },
      "core.folios.manage",
      (tx, txContext) => createFolioSeries(tx, txContext, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
