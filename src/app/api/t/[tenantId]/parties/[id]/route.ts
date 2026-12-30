import { z } from "zod";
import { runInTenantTx } from "@/core/db/tx";
import { AppError } from "@/core/http/errors";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import {
  getParty,
  updateConfirmedParty,
  updateDraftParty,
} from "@/modules/partners/services/parties";

const patchSchema = z.object({
  displayName: z.string().optional(),
  personType: z.string().optional(),
  origin: z.string().nullable().optional(),
  rfc: z.string().nullable().optional(),
  genericOrigin: z.string().nullable().optional(),
  street: z.string().nullable().optional(),
  exteriorNumber: z.string().nullable().optional(),
  interiorNumber: z.string().nullable().optional(),
  neighborhood: z.string().nullable().optional(),
  municipality: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  postalCode: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  whatsapp: z.string().nullable().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "partners.parties.read",
      },
      "partners.parties.read",
      (tx, txContext) => getParty(tx, txContext, id),
    );
    return jsonOk(payload, requestId);
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const body = patchSchema.parse(await request.json());
    const current = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "partners.parties.read",
      },
      "partners.parties.read",
      (tx, txContext) => getParty(tx, txContext, id),
    );
    if (current.status === "confirmado") {
      const payload = await runInTenantTx(
        {
          requestId,
          userId: session.userId,
          tenantId: session.tenantId,
          permission: "partners.parties.edit",
        },
        "partners.parties.edit",
        (tx, txContext) => updateConfirmedParty(tx, txContext, id, body),
      );
      return jsonOk(payload, requestId);
    }
    if (current.status !== "borrador") {
      throw new AppError(409, "conflict", "Ese tercero no se puede editar.");
    }
    const payload = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "partners.parties.draft",
      },
      "partners.parties.draft",
      (tx, txContext) => updateDraftParty(tx, txContext, id, body),
    );
    return jsonOk(payload, requestId);
  });
}
