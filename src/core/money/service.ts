import Decimal from "decimal.js";
import { AppError } from "../http/errors.ts";

export type DecimalText = string;
export type WrittenScale = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type MoneyValue = {
  amount: DecimalText;
  writtenScale: WrittenScale;
};

const MoneyDecimal = Decimal.clone({
  precision: 64,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -64,
  toExpPos: 64,
});

const CAPTURED_TEXT = /^(0|[1-9][0-9]*)(\.[0-9]+)?$/;
const INTERNAL_TEXT = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/;
const MAX_LINE_SCALE = 6;
const LINE_INTEGER_DIGITS = 12;
const TOTAL_INTEGER_DIGITS = 16;

function reject(message: string): never {
  throw new AppError(400, "bad_request", message);
}

function assertDecimalText(value: unknown): asserts value is DecimalText {
  if (typeof value !== "string") {
    reject("El importe o la cantidad debe viajar como texto decimal.");
  }
}

function writtenScaleOf(text: string): WrittenScale {
  const dot = text.indexOf(".");
  if (dot === -1) {
    return 0;
  }
  const digits = text.length - dot - 1;
  if (digits < 0 || digits > MAX_LINE_SCALE) {
    reject("El texto decimal admite como máximo 6 decimales.");
  }
  return digits as WrittenScale;
}

function parseDecimal(text: DecimalText, allowNegative: boolean): Decimal {
  assertDecimalText(text);
  if (!allowNegative && text.startsWith("-")) {
    reject("La captura no admite un valor negativo.");
  }
  const pattern = allowNegative ? INTERNAL_TEXT : CAPTURED_TEXT;
  if (!pattern.test(text) || text === "-0" || text.startsWith("-0.") || /e/i.test(text)) {
    reject("El texto decimal no es válido.");
  }
  const unsigned = text.startsWith("-") ? text.slice(1) : text;
  writtenScaleOf(unsigned);
  return new MoneyDecimal(text);
}

function fitsLine(value: Decimal): boolean {
  return value.abs().lt(new MoneyDecimal(10).pow(LINE_INTEGER_DIGITS));
}

function fitsTotal(value: Decimal): boolean {
  return value.abs().lt(new MoneyDecimal(10).pow(TOTAL_INTEGER_DIGITS));
}

function assertFitsLine(value: Decimal): void {
  if (!fitsLine(value)) {
    reject("El valor no cabe en la precisión permitida.");
  }
}

function formatScale(value: Decimal, scale: WrittenScale): DecimalText {
  return value.toFixed(scale, Decimal.ROUND_HALF_UP);
}

function calculated(value: Decimal): MoneyValue {
  const rounded = value.toDecimalPlaces(MAX_LINE_SCALE, Decimal.ROUND_HALF_UP);
  assertFitsLine(rounded);
  return {
    amount: formatScale(rounded, MAX_LINE_SCALE),
    writtenScale: MAX_LINE_SCALE,
  };
}

function readMoneyValue(value: unknown, allowNegative: boolean): { parsed: Decimal; money: MoneyValue } {
  if (!value || typeof value !== "object") {
    reject("El importe o la cantidad debe viajar como texto decimal.");
  }
  const candidate = value as { amount?: unknown; writtenScale?: unknown };
  assertDecimalText(candidate.amount);
  if (
    candidate.writtenScale !== 0 &&
    candidate.writtenScale !== 1 &&
    candidate.writtenScale !== 2 &&
    candidate.writtenScale !== 3 &&
    candidate.writtenScale !== 4 &&
    candidate.writtenScale !== 5 &&
    candidate.writtenScale !== 6
  ) {
    reject("La escala escrita no es válida.");
  }
  const parsed = parseDecimal(candidate.amount, allowNegative);
  const unsigned = candidate.amount.startsWith("-")
    ? candidate.amount.slice(1)
    : candidate.amount;
  const scale = writtenScaleOf(unsigned);
  if (scale !== candidate.writtenScale) {
    reject("La escala escrita no coincide con el texto decimal.");
  }
  assertFitsLine(parsed);
  return {
    parsed,
    money: { amount: candidate.amount, writtenScale: candidate.writtenScale },
  };
}

function halfUnit(scale: WrittenScale): Decimal {
  return new MoneyDecimal(10).pow(-scale).div(2);
}

function assertAnexo20(
  quantity: Decimal,
  unitValue: Decimal,
  quantityScale: WrittenScale,
  unitScale: WrittenScale,
  importe: Decimal,
): void {
  const tenToMinus12 = new MoneyDecimal(10).pow(-12);
  const lowerRaw = quantity
    .minus(halfUnit(quantityScale))
    .times(unitValue.minus(halfUnit(unitScale)));
  const upperRaw = quantity
    .plus(halfUnit(quantityScale))
    .minus(tenToMinus12)
    .times(unitValue.plus(halfUnit(unitScale)).minus(tenToMinus12));
  const lower = lowerRaw.toDecimalPlaces(MAX_LINE_SCALE, Decimal.ROUND_DOWN);
  const upper = upperRaw.toDecimalPlaces(MAX_LINE_SCALE, Decimal.ROUND_CEIL);
  if (importe.lt(lower) || importe.gt(upper)) {
    reject("El importe queda fuera del rango permitido.");
  }
}

function resultScale(a: MoneyValue, b: MoneyValue): WrittenScale {
  return (a.writtenScale >= b.writtenScale ? a.writtenScale : b.writtenScale) as WrittenScale;
}

export function acceptCaptured(text: DecimalText): MoneyValue {
  const parsed = parseDecimal(text, false);
  if (parsed.isNegative()) {
    reject("La captura no admite un valor negativo.");
  }
  assertFitsLine(parsed);
  return {
    amount: text,
    writtenScale: writtenScaleOf(text),
  };
}

export function multiplyCaptured(quantity: DecimalText, unitValue: DecimalText): MoneyValue {
  const qty = acceptCaptured(quantity);
  const unit = acceptCaptured(unitValue);
  const qtyValue = new MoneyDecimal(qty.amount);
  const unitAmount = new MoneyDecimal(unit.amount);
  const product = qtyValue.times(unitAmount);
  const rounded = product.toDecimalPlaces(MAX_LINE_SCALE, Decimal.ROUND_HALF_UP);
  if (qtyValue.gt(0) && unitAmount.gt(0)) {
    assertAnexo20(qtyValue, unitAmount, qty.writtenScale, unit.writtenScale, rounded);
  }
  return calculated(qtyValue.isZero() || unitAmount.isZero() ? new MoneyDecimal(0) : rounded);
}

export function compute(amount: DecimalText, writtenScale: WrittenScale = 6): MoneyValue {
  if (
    writtenScale !== 0 &&
    writtenScale !== 1 &&
    writtenScale !== 2 &&
    writtenScale !== 3 &&
    writtenScale !== 4 &&
    writtenScale !== 5 &&
    writtenScale !== 6
  ) {
    reject("La escala escrita no es válida.");
  }
  const parsed = parseDecimal(amount, true);
  return calculated(parsed);
}

export function add(a: MoneyValue, b: MoneyValue): MoneyValue {
  const left = readMoneyValue(a, true);
  const right = readMoneyValue(b, true);
  const sum = left.parsed.plus(right.parsed);
  assertFitsLine(sum);
  const scale = resultScale(left.money, right.money);
  return { amount: formatScale(sum, scale), writtenScale: scale };
}

export function subtract(a: MoneyValue, b: MoneyValue): MoneyValue {
  const left = readMoneyValue(a, true);
  const right = readMoneyValue(b, true);
  const difference = left.parsed.minus(right.parsed);
  assertFitsLine(difference);
  const scale = resultScale(left.money, right.money);
  return { amount: formatScale(difference, scale), writtenScale: scale };
}

export function divide(a: MoneyValue, b: MoneyValue): MoneyValue {
  const left = readMoneyValue(a, true);
  const right = readMoneyValue(b, true);
  if (right.parsed.isZero()) {
    reject("No se puede dividir entre cero.");
  }
  return calculated(left.parsed.div(right.parsed));
}

export function compare(a: MoneyValue, b: MoneyValue): -1 | 0 | 1 {
  const left = readMoneyValue(a, true);
  const right = readMoneyValue(b, true);
  const cmp = left.parsed.comparedTo(right.parsed);
  if (cmp < 0) {
    return -1;
  }
  if (cmp > 0) {
    return 1;
  }
  return 0;
}

export function roundTotalMxn(lineAmounts: MoneyValue[]): DecimalText {
  if (!Array.isArray(lineAmounts)) {
    reject("Los importes de partida no son válidos.");
  }
  let sum = new MoneyDecimal(0);
  for (const line of lineAmounts) {
    sum = sum.plus(readMoneyValue(line, true).parsed);
  }
  const rounded = sum.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (!fitsTotal(rounded)) {
    reject("El valor no cabe en la precisión permitida.");
  }
  return rounded.toFixed(2, Decimal.ROUND_HALF_UP);
}

export function absorbResidual(input: {
  remainingQty: MoneyValue;
  remainingValue: MoneyValue;
  outboundQty: MoneyValue;
}): MoneyValue {
  if (!input || typeof input !== "object") {
    reject("El residual de inventario no es válido.");
  }
  const remainingQty = readMoneyValue(input.remainingQty, false);
  const remainingValue = readMoneyValue(input.remainingValue, true);
  const outboundQty = readMoneyValue(input.outboundQty, false);
  if (remainingQty.parsed.isNegative() || outboundQty.parsed.isNegative()) {
    reject("La captura no admite un valor negativo.");
  }
  if (outboundQty.parsed.gt(remainingQty.parsed)) {
    reject("La salida es mayor que la existencia restante.");
  }
  if (outboundQty.parsed.eq(remainingQty.parsed)) {
    return calculated(remainingValue.parsed);
  }
  throw new AppError(
    409,
    "conflict",
    "La política de costeo todavía no está decidida.",
  );
}

export const MoneyService = {
  acceptCaptured,
  multiplyCaptured,
  compute,
  add,
  subtract,
  divide,
  compare,
  roundTotalMxn,
  absorbResidual,
};
