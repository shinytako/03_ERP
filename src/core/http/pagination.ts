import { AppError } from "./errors.ts";
import { isUuid } from "../ids.ts";

export function parseLimit(url: URL): number {
  const raw = url.searchParams.get("limit");
  if (!raw) {
    return 50;
  }
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError(400, "bad_request", "El límite de la lista no es válido.");
  }
  return limit;
}

export function parseCursor(url: URL): string | undefined {
  const cursor = url.searchParams.get("cursor") ?? undefined;
  if (cursor && !isUuid(cursor)) {
    throw new AppError(400, "bad_request", "El cursor no es válido.");
  }
  return cursor;
}

export function pageOf<T extends { id: string }>(
  rows: T[],
  limit: number,
): { items: T[]; next_cursor: string | null } {
  const extra = rows.length > limit;
  const items = rows.slice(0, limit);
  return {
    items,
    next_cursor: extra ? (items[items.length - 1]?.id ?? null) : null,
  };
}
