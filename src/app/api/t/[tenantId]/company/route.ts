import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { getCompany, updateCompany } from "@/core/master/company";

const patchSchema = z.object({
  legalName: z.string(),
  tradeName: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  street: z.string().nullable().optional(),
  exteriorNumber: z.string().nullable().optional(),
  interiorNumber: z.string().nullable().optional(),
  neighborhood: z.string().nullable().optional(),
  municipality: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  postalCode: z.string().nullable().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.company.configure",
      },
      "core.company.configure",
      (tx, txContext) => getCompany(tx, txContext),
    );
    return jsonOk(payload, requestId);
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const raw = (await request.json()) as Record<string, unknown>;
    if ("rfc" in raw) {
      throw new AppError(400, "bad_request", "El RFC de la empresa no se puede cambiar.");
    }
    if ("status" in raw) {
      throw new AppError(400, "bad_request", "El estado de la empresa no se puede cambiar.");
    }
    const body = patchSchema.parse(raw);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.company.configure",
      },
      "core.company.configure",
      (tx, txContext) => updateCompany(tx, txContext, body),
    );
    return jsonOk(payload, requestId);
  });
}
