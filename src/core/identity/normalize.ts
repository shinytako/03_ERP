const RFC_RE = /^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$/;

export function normalizeRfc(rfc: string): string {
  return rfc.trim().toUpperCase();
}

export function normalizeLogin(login: string): string {
  return login.trim().toLowerCase();
}

export function isValidRfc(rfc: string): boolean {
  const normalized = normalizeRfc(rfc);
  return (
    (normalized.length === 12 || normalized.length === 13) && RFC_RE.test(normalized)
  );
}
