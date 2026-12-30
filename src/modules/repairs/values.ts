import { AppError } from "@/core/http/errors";
import { MoneyService, type MoneyValue, type WrittenScale } from "@/core/money/service";

export const ZERO: MoneyValue = MoneyService.acceptCaptured("0");

/** Recupera de numeric(18,6) el texto con la escala que se escribió. */
export function quantityFromDb(text: string, scale: number): MoneyValue {
  const [integer = "0", decimals = ""] = text.split(".");
  const amount = scale === 0 ? integer : `${integer}.${decimals.padEnd(6, "0").slice(0, scale)}`;
  return { amount, writtenScale: scale as WrittenScale };
}

export function acceptQuantity(text: string): MoneyValue {
  const quantity = MoneyService.acceptCaptured(text);
  if (MoneyService.compare(quantity, ZERO) !== 1) {
    throw new AppError(400, "bad_request", "La cantidad debe ser mayor que cero.");
  }
  return quantity;
}

export function requireDate(value: string): string {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, "bad_request", "La fecha no es válida.");
  }
  return value;
}

export function requireText(value: string | null | undefined, message: string): string {
  const text = value?.trim() ?? "";
  if (!text) {
    throw new AppError(400, "bad_request", message);
  }
  return text;
}

export function requireMotive(reason: string | null | undefined): string {
  return requireText(reason, "El motivo es obligatorio.");
}

export function optionalText(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

export function isoOf(value: Date | string): string {
  return new Date(value).toISOString();
}
