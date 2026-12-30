import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { idSchema, reportSchema } from "@/modules/manufacturing/schemas";
import { createReport, listReports } from "@/modules/manufacturing/services/reports";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const orderId = idSchema.parse(id);
    const url = new URL(request.url);
    const page = { limit: parseLimit(url), cursor: parseCursor(url) };
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "manufacturing.reports.read",
      },
      "manufacturing.reports.read",
      (tx, txContext) => listReports(tx, txContext, orderId, page),
    );
    return jsonOk(payload, requestId);
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session, branchId } = await readTenantRequest(request, tenantId, {
      mutation: true,
      requireBranch: true,
    });
    const orderId = idSchema.parse(id);
    const body = reportSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        branchId,
        permission: "manufacturing.reports.draft",
      },
      "manufacturing.reports.draft",
      (tx, txContext) => createReport(tx, txContext, orderId, body),
      { requireBranch: true },
    );
    return jsonOk(payload, requestId);
  });
}
