import { trackingMessage, type ApiErrorPayload } from "@/core/shell/errors";
import type { ShellSession } from "@/core/shell/session";

export type PartyOption = { id: string; displayName: string; status: string };

export type ItemOption = { id: string; sku: string; name: string; status: string };

export type UserOption = { id: string; login: string; displayName: string; status: string };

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

/** Recorre todas las páginas de una lista, para los selectores. */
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

/** Mutación con CSRF y sucursal activa. */
export function sendJson<T>(
  session: ShellSession,
  method: "POST" | "PATCH" | "PUT",
  url: string,
  body: unknown,
  fallback = "No se pudo completar la operación.",
): Promise<Result<T>> {
  return requestJson<T>(url, fallback, {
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
  sin_visita: "Sin visita",
  pendiente: "Pendiente",
  resuelta: "Resuelta",
  resuelto: "Resuelto",
  conciliada: "Conciliada",
  con_diferencia: "Con diferencia",
  por_revisar: "Por revisar",
  carga: "Carga",
  consumo: "Consumo",
  devolucion: "Devolución",
  anulacion: "Anulación",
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

/** Fecha sin hora: se reordena el texto para no moverla de día por la zona horaria. */
export function formatDate(date: string | null): string {
  return date ? date.split("-").reverse().join("/") : "—";
}

export function itemText(sku: string | null, name: string | null): string {
  return sku ? `${sku} · ${name ?? ""}` : "Artículo no disponible en Catálogo";
}

export function partyText(name: string | null): string {
  return name ?? "No disponible en Terceros";
}

const TIME_ZONE = "America/Mexico_City";

/** Valor de un campo `datetime-local` en la hora de Ciudad de México. */
export function toLocalInput(iso: string): string {
  return new Date(iso).toLocaleString("sv-SE", { timeZone: TIME_ZONE }).slice(0, 16).replace(" ", "T");
}

/** La hora de Ciudad de México es UTC-6 todo el año. */
export function fromLocalInput(value: string): string {
  return `${value}:00-06:00`;
}

export function todayInput(): string {
  return toLocalInput(new Date().toISOString()).slice(0, 10);
}
