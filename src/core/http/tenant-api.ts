import {
  requireDeclaredTenant,
  requireSession,
  requireSessionCsrf,
} from "../auth/request-session.ts";
import type { SessionRecord } from "../auth/session.ts";
import { AppError } from "./errors.ts";
import { requireBranchHeader } from "./branch.ts";
import { requireMutationOrigin } from "./handler.ts";
import { isUuid } from "../ids.ts";

export async function readTenantRequest(
  request: Request,
  tenantId: string,
  options: { mutation?: boolean; requireBranch?: boolean } = {},
): Promise<{ session: SessionRecord; branchId?: string }> {
  if (!isUuid(tenantId)) {
    throw new AppError(400, "bad_request", "Falta la empresa.");
  }
  if (options.mutation) {
    requireMutationOrigin(request);
  }
  const { session } = await requireSession(request);
  requireDeclaredTenant(session, tenantId);
  if (options.mutation) {
    requireSessionCsrf(request, session);
  }
  const branchId = options.requireBranch ? requireBranchHeader(request) : undefined;
  return { session, branchId };
}
