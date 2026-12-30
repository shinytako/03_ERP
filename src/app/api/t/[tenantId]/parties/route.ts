import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { parseCursor, parseLimit } from "@/core/http/pagination";
import { readTenantRequest } from "@/core/http/tenant-api";
import { createParty, listParties } from "@/modules/partners/services/parties";

const createSchema = z.object({
  displayName: z.string(),
  personType: z.string(),
  rfc: z.string().nullable().optional(),
  genericOrigin: z.string().nullable().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const url = new URL(request.url);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "partners.parties.read",
      },
      "partners.parties.read",
      (tx, txContext) =>
        listParties(tx, txContext, { limit: parseLimit(url), cursor: parseCursor(url) }),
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
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const body = createSchema.parse(await request.json());
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "partners.parties.draft",
      },
      "partners.parties.draft",
      (tx, txContext) => createParty(tx, txContext, body),
    );
    return jsonOk(payload, requestId);
  });
}
