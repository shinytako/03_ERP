import { isValidRfc, normalizeRfc } from "@/core/identity/normalize";
import { AppError } from "@/core/http/errors";
import { GENERIC_RFC_EXTRANJERO, GENERIC_RFC_NACIONAL } from "./permissions";

export type RfcOrigin = "nacional" | "extranjero";
export type RfcSource = "capturado" | "generico";

export type ResolvedRfc = {
  rfc: string;
  rfcSource: RfcSource;
  rfcOrigin: RfcOrigin | null;
};

export function isGenericRfc(rfc: string): boolean {
  return rfc === GENERIC_RFC_NACIONAL || rfc === GENERIC_RFC_EXTRANJERO;
}

export function resolveCapturedRfc(raw: string): ResolvedRfc {
  const rfc = normalizeRfc(raw);
  if (!rfc) {
    throw new AppError(400, "bad_request", "El RFC está vacío.");
  }
  if (!isValidRfc(rfc)) {
    throw new AppError(400, "bad_request", "El RFC no es válido.");
  }
  return { rfc, rfcSource: "capturado", rfcOrigin: null };
}

export function resolveGenericRfc(origin: string): ResolvedRfc {
  if (origin === "nacional") {
    return { rfc: GENERIC_RFC_NACIONAL, rfcSource: "generico", rfcOrigin: "nacional" };
  }
  if (origin === "extranjero") {
    return { rfc: GENERIC_RFC_EXTRANJERO, rfcSource: "generico", rfcOrigin: "extranjero" };
  }
  throw new AppError(400, "bad_request", "Indica si el tercero es nacional o extranjero.");
}

export function resolvePartyRfc(input: {
  rfc?: string | null;
  genericOrigin?: string | null;
}): ResolvedRfc {
  const captured = input.rfc?.trim() ?? "";
  if (captured) {
    return resolveCapturedRfc(captured);
  }
  if (input.genericOrigin) {
    return resolveGenericRfc(input.genericOrigin);
  }
  throw new AppError(400, "bad_request", "El RFC no está lleno.");
}
