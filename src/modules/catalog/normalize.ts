export function normalizeSku(sku: string): string {
  return sku.trim().toUpperCase();
}

export function normalizeUnitCode(code: string): string {
  return code.trim().toUpperCase();
}

export function normalizeClassificationCode(code: string): string {
  return code.trim().toUpperCase();
}
