import { AppError } from "@/core/http/errors";
import { MoneyService, type MoneyValue, type WrittenScale } from "@/core/money/service";
import { OCCURRED_WINDOW_DAYS } from "./manifest";

export const ZERO: MoneyValue = MoneyService.acceptCaptured("0");
export const ONE_DAY: MoneyValue = MoneyService.acceptCaptured("1");

/** Recupera de numeric(18,6) el texto con la escala que se escribió. */
export function quantityFromDb(text: string, scale: number): MoneyValue {
  const [integer = "0", decimals = ""] = text.split(".");
  const amount = scale === 0 ? integer : `${integer}.${decimals.padEnd(6, "0").slice(0, scale)}`;
  return { amount, writtenScale: scale as WrittenScale };
}

export function isPositive(value: MoneyValue): boolean {
  return MoneyService.compare(value, ZERO) === 1;
}

export function acceptQuantity(text: string): MoneyValue {
  const quantity = MoneyService.acceptCaptured(text);
  if (!isPositive(quantity)) {
    throw new AppError(400, "bad_request", "La cantidad debe ser mayor que cero.");
  }
  return quantity;
}

export function acceptDays(text: string): MoneyValue {
  const days = MoneyService.acceptCaptured(text);
  if (days.writtenScale !== 0 || !isPositive(days)) {
    throw new AppError(400, "bad_request", "Los días deben ser un entero mayor que cero.");
  }
  return days;
}

export function requireDate(value: string): string {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, "bad_request", "La fecha no es válida.");
  }
  return value;
}

export function requireMotive(reason: string | null | undefined): string {
  const motive = reason?.trim() ?? "";
  if (!motive) {
    throw new AppError(400, "bad_request", "El motivo es obligatorio.");
  }
  return motive;
}

export function optionalText(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

export function isoOf(value: Date | string): string {
  return new Date(value).toISOString();
}

/** Regla 14: el hecho no es posterior a la confirmación ni anterior en más de 7 días. */
export function withinOccurredWindow(occurredAt: string, confirmedAt: string): boolean {
  const elapsed = new Date(confirmedAt).getTime() - new Date(occurredAt).getTime();
  return elapsed >= 0 && elapsed <= OCCURRED_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}
