import { runInTenantTx } from "@/core/db/tx";
import { handleRoute, jsonOk } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { AppError } from "@/core/http/errors";
import { isUuid } from "@/core/ids";
import { runIdempotentTenantTx } from "@/core/idempotency/run";
import { fileSha256, importPayloadHash } from "@/core/import/hash";
import { ImportRejectedError } from "@/core/import/reject";
import {
  executeImport,
  prepareImport,
  recordFailedImport,
  type ImportAdapter,
} from "@/core/import/service";
import {
  insertImportedItems,
  validateCatalogAgainstDb,
  validateCatalogSheet,
  type CatalogImportRow,
} from "@/modules/catalog/import";
import {
  insertImportedParties,
  validatePartnerSheet,
  validatePartnersAgainstDb,
  type PartnerImportRow,
} from "@/modules/partners/import";

export const runtime = "nodejs";

const partnersAdapter: ImportAdapter<PartnerImportRow> = {
  moduleKey: "partners",
  permission: "partners.parties.import",
  readPermission: "partners.parties.read",
  validateSheet: validatePartnerSheet,
  validateDb: validatePartnersAgainstDb,
  insertRows: insertImportedParties,
};

const catalogAdapter: ImportAdapter<CatalogImportRow> = {
  moduleKey: "catalog",
  permission: "catalog.items.import",
  readPermission: "catalog.items.read",
  validateSheet: validateCatalogSheet,
  validateDb: validateCatalogAgainstDb,
  insertRows: insertImportedItems,
};

async function runModuleImport<Row>(
  adapter: ImportAdapter<Row>,
  input: {
    requestId: string;
    userId: string;
    tenantId: string;
    clientOperationId: string;
    fileName: string;
    bytes: Buffer;
    sha256: string;
  },
) {
  const tenantContext = {
    requestId: input.requestId,
    userId: input.userId,
    tenantId: input.tenantId,
    permission: adapter.permission,
  };
  try {
    return await runIdempotentTenantTx(tenantContext, adapter.permission, {
      clientOperationId: input.clientOperationId,
      payload: { moduleKey: adapter.moduleKey, sha256: input.sha256 },
      payloadHash: importPayloadHash(input.sha256, adapter.moduleKey, input.tenantId),
      lease: "import",
      prepare: () => prepareImport(adapter, input.fileName, input.bytes),
      execute: (tx, txContext, prepared) => {
        if (!prepared) {
          throw new AppError(500, "internal", "Falta la validación previa.");
        }
        return executeImport(tx, txContext, adapter, prepared);
      },
    });
  } catch (error) {
    if (error instanceof ImportRejectedError) {
      await runInTenantTx(tenantContext, adapter.permission, (tx, txContext) =>
        recordFailedImport(tx, txContext, error.report, adapter.moduleKey),
      );
    }
    throw error;
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId } = await context.params;
    const { session } = await readTenantRequest(request, tenantId, { mutation: true });
    const form = await request.formData();
    const moduleKey = String(form.get("moduleKey") ?? "");
    const clientOperationId = String(form.get("clientOperationId") ?? "");
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new AppError(400, "bad_request", "Falta el archivo.");
    }
    if (!isUuid(clientOperationId)) {
      throw new AppError(400, "bad_request", "Falta el identificador de la operación.");
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const sha256 = fileSha256(bytes);
    const input = {
      requestId,
      userId: session.userId,
      tenantId: session.tenantId,
      clientOperationId,
      fileName: file.name,
      bytes,
      sha256,
    };
    if (moduleKey === "partners") {
      return jsonOk(await runModuleImport(partnersAdapter, input), requestId);
    }
    if (moduleKey === "catalog") {
      return jsonOk(await runModuleImport(catalogAdapter, input), requestId);
    }
    throw new AppError(400, "bad_request", "El módulo de importación no es válido.");
  });
}
