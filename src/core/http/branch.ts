import { AppError } from "./errors.ts";
import { isUuid } from "../ids.ts";

export function requireBranchHeader(request: Request): string {
  const branchId = request.headers.get("x-branch-id")?.trim() ?? "";
  if (!branchId || !isUuid(branchId)) {
    throw new AppError(400, "bad_request", "Falta la sucursal.");
  }
  return branchId;
}
