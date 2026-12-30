import { AppError } from "@/core/http/errors";
import { MoneyService, type MoneyValue, type WrittenScale } from "@/core/money/service";

export const ZERO: MoneyValue = MoneyService.acceptCaptured("0");

/** Recupera de numeric(18,6) el texto con la escala que se escribió. */
export function quantityFromDb(text: string, scale: number): MoneyValue {
  const [integer = "0", decimals = ""] = text.split(".");
  const amount = scale === 0 ? integer : `${integer}.${decimals.padEnd(6, "0").slice(0, scale)}`;
  return { amount, writtenScale: scale as WrittenScale };
}

/** Texto no negativo que ya entregó un servicio, con su escala. */
export function valueOf(text: string): MoneyValue {
  return { amount: text, writtenScale: (text.split(".")[1]?.length ?? 0) as WrittenScale };
}

export function isPositive(quantity: MoneyValue): boolean {
  return MoneyService.compare(quantity, ZERO) === 1;
}

export function acceptQuantity(text: string): MoneyValue {
  const quantity = MoneyService.acceptCaptured(text);
  if (!isPositive(quantity)) {
    throw new AppError(400, "bad_request", "La cantidad debe ser mayor que cero.");
  }
  return quantity;
}

/**
 * Resta para mostrar. MoneyService no vuelve a leer un valor entre −1 y 0, como "-0.5":
 * el resultado sale como texto y nunca regresa como operando (SPEC §3.6).
 */
export function shownDifference(left: MoneyValue, right: MoneyValue): string {
  return MoneyService.subtract(left, right).amount;
}

export function requireDate(value: string): string {
  const parsed =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith("0000")
      ? new Date(`${value}T00:00:00Z`)
      : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, "bad_request", "La fecha no es válida.");
  }
  return value;
}

export function optionalText(value: string | null | undefined): string | null {
  const text = value?.trim() || null;
  // PostgreSQL no guarda este carácter, y el error llevaría el texto al registro del servidor.
  if (text?.includes("\u0000")) {
    throw new AppError(400, "bad_request", "El texto tiene un carácter no válido.");
  }
  return text;
}

export function requireMotive(reason: string | null | undefined): string {
  const text = optionalText(reason);
  if (!text) {
    throw new AppError(400, "bad_request", "El motivo es obligatorio.");
  }
  return text;
}

export function isoOf(value: Date | string): string {
  return new Date(value).toISOString();
}
