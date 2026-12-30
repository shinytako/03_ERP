import { sql } from "drizzle-orm";
import { runInTenantTx } from "@/core/db/tx";
import { handleRoute } from "@/core/http/handler";
import { readTenantRequest } from "@/core/http/tenant-api";
import { AppError } from "@/core/http/errors";
import { auditImportDownload, downloadStoredImport, loadImportFile } from "@/core/import/service";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  return handleRoute(request, async (requestId) => {
    const { tenantId, id } = await context.params;
    const { session } = await readTenantRequest(request, tenantId);
    const permissions = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.session.use",
      },
      "core.session.use",
      async (tx) => {
        const rows = await tx.execute<{ permission_code: string }>(sql`
          select rp.permission_code
          from user_roles ur
          join roles r on r.id = ur.role_id
          join role_permissions rp on rp.role_id = r.id
          where ur.user_id = ${session.userId}::uuid
            and ur.tenant_id = ${session.tenantId}::uuid
            and r.status = 'activo'
        `);
        return rows.map((row) => row.permission_code);
      },
    );

    const stored = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission: "core.session.use",
      },
      "core.session.use",
      (tx, txContext) => loadImportFile(tx, txContext, id),
    );

    const needed =
      stored.moduleKey === "partners"
        ? ["partners.parties.import", "partners.parties.read"]
        : ["catalog.items.import", "catalog.items.read"];
    if (!needed.some((permission) => permissions.includes(permission))) {
      throw new AppError(403, "forbidden", "No tienes permiso.");
    }

    const permission = needed.find((item) => permissions.includes(item)) ?? "core.session.use";
    const file = await runInTenantTx(
      {
        requestId,
        userId: session.userId,
        tenantId: session.tenantId,
        permission,
      },
      permission,
      async (tx, txContext) => {
        const current = await loadImportFile(tx, txContext, id);
        await auditImportDownload(tx, txContext, current.id, current.fileName);
        return current;
      },
    );
    const bytes = await downloadStoredImport(file.objectKey);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${file.fileName.replaceAll(/["\\\r\n]/g, "_")}"`,
        "X-Request-Id": requestId,
      },
    });
  });
}
