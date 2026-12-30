import { trackingMessage, type ApiErrorPayload } from "@/core/shell/errors";

export type WarehouseOption = {
  id: string;
  code: string;
  name: string;
  status: string;
  assigned: boolean;
};

export type ReasonOption = {
  id: string;
  code: string;
  name: string;
  isSeed: boolean;
  linkedModuleKey: string | null;
  status: string;
};

export type ProductOption = {
  id: string;
  sku: string;
  name: string;
  itemType: string;
  lotTracked: boolean;
  status: string;
};

export type OriginFolioOption = {
  id: string;
  folio: string;
};

export type Result<T> = { ok: true; data: T } | { ok: false; message: string };

export async function requestJson<T>(
  url: string,
  fallback: string,
  init?: RequestInit,
): Promise<Result<T>> {
  try {
    const response = await fetch(url, init);
    const payload = (await response.json()) as unknown;
    if (!response.ok) {
      return { ok: false, message: trackingMessage(payload as ApiErrorPayload, fallback) };
    }
    return { ok: true, data: payload as T };
  } catch {
    return { ok: false, message: fallback };
  }
}

/** Recorre todas las páginas de una lista, para los selectores. */
export async function requestAll<T>(url: string, fallback: string): Promise<Result<T[]>> {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const query: string = `limit=100${cursor ? `&cursor=${cursor}` : ""}`;
    const join = url.includes("?") ? "&" : "?";
    const page: Result<{ items: T[]; next_cursor?: string | null }> = await requestJson(
      `${url}${join}${query}`,
      fallback,
    );
    if (!page.ok) {
      return page;
    }
    items.push(...page.data.items);
    cursor = page.data.next_cursor ?? null;
  } while (cursor);
  return { ok: true, data: items };
}

const LABELS: Record<string, string> = {
  entrada: "Entrada",
  salida: "Salida",
  ajuste: "Ajuste",
  "contra-movimiento": "Contra-movimiento",
  aumento: "Aumento",
  disminucion: "Disminución",
  interno: "Interno",
  field_service: "Servicio técnico",
  repair: "Reparaciones",
  manufacturing: "Fabricaciones",
};

export function labelOf(value: string): string {
  return LABELS[value] ?? value;
}

export function movementLabel(type: string, direction?: string | null): string {
  return direction ? `${labelOf(type)} · ${labelOf(direction)}` : labelOf(type);
}

/** Separador de miles sobre el texto decimal, sin convertirlo a number. */
export function formatDecimal(text: string | null): string {
  if (text === null) {
    return "—";
  }
  const [integer = "", decimals] = text.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decimals === undefined ? grouped : `${grouped}.${decimals}`;
}

export function productText(sku: string | null, name: string | null): string {
  return sku ? `${sku} · ${name ?? ""}` : "Artículo no disponible en Catálogo";
}
