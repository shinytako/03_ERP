import { AppError } from "@/core/http/errors";
import { MoneyService, type MoneyValue, type WrittenScale } from "@/core/money/service";

/**
 * Costo promedio por producto, almacén y lote (SPEC-ALMACEN §3.6).
 * Toda la aritmética pasa por MoneyService; aquí solo se decide qué operación corresponde.
 */
export type BalanceState = {
  quantity: MoneyValue;
  unitCost: MoneyValue;
  stockValue: MoneyValue;
};

export type CostedLine = { unitCost: MoneyValue; amount: MoneyValue; next: BalanceState };

const CALCULATED_ZERO = MoneyService.compute("0");

/** NUMERIC(18,6) llega como texto con 6 decimales; se devuelve con su escala escrita. */
export function moneyFromDb(text: string, scale: number): MoneyValue {
  const [integer = "0", decimals = ""] = text.split(".");
  const amount = scale === 0 ? integer : `${integer}.${decimals.padEnd(6, "0").slice(0, scale)}`;
  return { amount, writtenScale: scale as WrittenScale };
}

export function emptyBalance(): BalanceState {
  return {
    quantity: MoneyService.acceptCaptured("0"),
    unitCost: CALCULATED_ZERO,
    stockValue: CALCULATED_ZERO,
  };
}

function isZero(value: MoneyValue): boolean {
  return MoneyService.compare(value, CALCULATED_ZERO) === 0;
}

function withAverage(quantity: MoneyValue, stockValue: MoneyValue): BalanceState {
  return {
    quantity,
    stockValue,
    unitCost: isZero(quantity) ? CALCULATED_ZERO : MoneyService.divide(stockValue, quantity),
  };
}

/** Entrada, ajuste de aumento o reverso de una salida: suma cantidad y valor y recalcula el promedio. */
export function applyInbound(
  balance: BalanceState,
  quantity: MoneyValue,
  amount: MoneyValue,
): BalanceState {
  return withAverage(
    MoneyService.add(balance.quantity, quantity),
    MoneyService.add(balance.stockValue, amount),
  );
}

/** Salida o ajuste de disminución: costo promedio, o residual si agota la existencia. */
export function applyOutbound(balance: BalanceState, quantity: MoneyValue): CostedLine {
  const comparison = MoneyService.compare(quantity, balance.quantity);
  if (comparison === 1) {
    throw new AppError(409, "conflict", "La salida es mayor que la existencia disponible.");
  }
  if (comparison === 0) {
    const amount = MoneyService.absorbResidual({
      remainingQty: balance.quantity,
      remainingValue: balance.stockValue,
      outboundQty: quantity,
    });
    return {
      amount,
      unitCost: MoneyService.divide(amount, quantity),
      next: withAverage(MoneyService.subtract(balance.quantity, quantity), CALCULATED_ZERO),
    };
  }
  const average = MoneyService.multiplyCaptured(quantity.amount, balance.unitCost.amount);
  // El promedio va redondeado a 6 decimales: su producto puede rebasar el valor restante
  // por millonésimas. El valor de una existencia no baja de cero.
  const amount =
    MoneyService.compare(average, balance.stockValue) === 1 ? balance.stockValue : average;
  return {
    amount,
    unitCost: balance.unitCost,
    next: {
      quantity: MoneyService.subtract(balance.quantity, quantity),
      stockValue: MoneyService.subtract(balance.stockValue, amount),
      unitCost: balance.unitCost,
    },
  };
}

/** Reverso de una entrada o aumento: resta la cantidad y el valor originales. */
export function reverseInbound(
  balance: BalanceState,
  quantity: MoneyValue,
  amount: MoneyValue,
): BalanceState {
  const quantityLeft = MoneyService.compare(balance.quantity, quantity);
  const valueLeft = MoneyService.compare(balance.stockValue, amount);
  // Existencia cero implica valor cero, y el valor no queda negativo (000A §5.1).
  if (quantityLeft === -1 || valueLeft === -1 || (quantityLeft === 0 && valueLeft !== 0)) {
    throw new AppError(
      409,
      "conflict",
      "No se puede anular: la existencia de esa entrada ya fue consumida.",
    );
  }
  return withAverage(
    MoneyService.subtract(balance.quantity, quantity),
    MoneyService.subtract(balance.stockValue, amount),
  );
}
