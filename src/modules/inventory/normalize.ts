import { AppError } from "@/core/http/errors";

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Folio de la orden de origen, según 000A §8.3. */
export function normalizeOriginFolio(folio: string): string {
  const normalized = folio.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z0-9]+-[0-9]+$/.test(normalized)) {
    throw new AppError(400, "bad_request", "El folio de origen no es válido.");
  }
  return normalized;
}
