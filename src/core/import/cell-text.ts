export function cellToText(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof value === "number") {
    throw new Error("numeric_cell_not_text");
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value).trim() || null;
}

export function isRowEmpty(row: Array<string | null>): boolean {
  return row.every((cell) => cell === null || cell === "");
}
