import { trackingMessage, type ApiErrorPayload } from "@/core/shell/errors";
import type { ShellSession } from "@/core/shell/session";

export type ProductOption = {
  id: string;
  sku: string;
  name: string;
  unitCode: string;
  itemType: string;
  manufacturable: boolean;
  status: string;
};

export type Result<T> = { ok: true; data: T } | { ok: false; message: string };

export type Page<T> = { items: T[]; next_cursor: string | null };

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

/** Recorre todas las páginas de una lista. */
export async function requestAll<T>(url: string, fallback: string): Promise<Result<T[]>> {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const page: Result<Page<T>> = await requestJson(
      `${url}?limit=100${cursor ? `&cursor=${cursor}` : ""}`,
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

/** Productos confirmados de Catálogo, para los selectores. */
export async function requestProducts(tenantId: string): Promise<Result<ProductOption[]>> {
  const result = await requestAll<ProductOption>(
    `/api/t/${tenantId}/catalog`,
    "No se pudo leer el catálogo.",
  );
  return result.ok
    ? {
        ok: true,
        data: result.data.filter(
          (item) => item.status === "confirmado" && item.itemType === "producto",
        ),
      }
    : result;
}

/** Mutación con CSRF y sucursal activa. */
export function sendJson<T>(
  session: ShellSession,
  method: "POST" | "PATCH",
  url: string,
  body: unknown,
): Promise<Result<T>> {
  return requestJson<T>(url, "No se pudo completar la operación.", {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": session.csrfToken,
      "X-Branch-Id": session.branchId ?? "",
    },
    body: JSON.stringify(body),
  });
}

const LABELS: Record<string, string> = {
  sin_reporte: "Sin reporte",
  en_proceso: "En proceso",
  terminada: "Terminada",
  parcial: "Parcial",
  final: "Final",
  conciliada: "Conciliada",
  con_diferencia: "Con diferencia",
  por_revisar: "Por revisar",
};

export function labelOf(value: string | null): string {
  return value === null ? "—" : (LABELS[value] ?? value);
}

export function branchText(session: ShellSession, branchId: string | null | undefined): string {
  const branch = session.branches.find((item) => item.id === branchId);
  return branch ? `${branch.code} · ${branch.name}` : "Sucursal no asignada a tu cuenta";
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

/** Diferencia calculada por el servidor, con signo también cuando es positiva. */
export function formatDifference(text: string | null): string {
  const positive = text !== null && !text.startsWith("-") && /[1-9]/.test(text);
  return `${positive ? "+" : ""}${formatDecimal(text)}`;
}

export function productText(sku: string | null, name: string | null): string {
  return sku ? `${sku} · ${name ?? ""}` : "Producto no disponible en Catálogo";
}

/** Fecha de hoy en Ciudad de México, para un campo de fecha. */
export function todayInput(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}
