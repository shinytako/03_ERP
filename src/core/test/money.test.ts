import Decimal from "decimal.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeValkey } from "../auth/valkey.ts";
import { createTenantWithAdmin } from "../bootstrap/create-tenant.ts";
import { closeDb } from "../db/client.ts";
import { AppError } from "../http/errors.ts";
import { MoneyService, type MoneyValue, type WrittenScale } from "../money/service.ts";
import { appSql, migratorSql } from "./db.ts";
import { testRfc } from "./rfc.ts";

function rfcOf(prefix: string): string {
  return testRfc(prefix);
}

function captured(text: string): MoneyValue {
  return MoneyService.acceptCaptured(text);
}

function halfUnit(scale: WrittenScale): Decimal {
  return new Decimal(10).pow(-scale).div(2);
}

function anexoBounds(quantity: string, unitValue: string): { lower: Decimal; upper: Decimal } {
  const qty = new Decimal(quantity);
  const unit = new Decimal(unitValue);
  const qtyScale = (quantity.includes(".") ? quantity.length - quantity.indexOf(".") - 1 : 0) as WrittenScale;
  const unitScale = (unitValue.includes(".") ? unitValue.length - unitValue.indexOf(".") - 1 : 0) as WrittenScale;
  const tenToMinus12 = new Decimal(10).pow(-12);
  const lowerRaw = qty.minus(halfUnit(qtyScale)).times(unit.minus(halfUnit(unitScale)));
  const upperRaw = qty
    .plus(halfUnit(qtyScale))
    .minus(tenToMinus12)
    .times(unit.plus(halfUnit(unitScale)).minus(tenToMinus12));
  return {
    lower: lowerRaw.toDecimalPlaces(6, Decimal.ROUND_DOWN),
    upper: upperRaw.toDecimalPlaces(6, Decimal.ROUND_CEIL),
  };
}

describe("MoneyService", () => {
  it('"0" × "0" se acepta y el importe queda con escala 6', () => {
    const importe = MoneyService.multiplyCaptured("0", "0");
    expect(importe.writtenScale).toBe(6);
    expect(MoneyService.compare(importe, captured("0"))).toBe(0);
    expect(typeof importe.amount).toBe("string");
  });

  it('"10.50" × "2.0" produce importe con escala 6 y conserva el viaje decimal', () => {
    const quantity = MoneyService.acceptCaptured("10.50");
    const unitValue = MoneyService.acceptCaptured("2.0");
    expect(quantity).toEqual({ amount: "10.50", writtenScale: 2 });
    expect(unitValue).toEqual({ amount: "2.0", writtenScale: 1 });

    const importe = MoneyService.multiplyCaptured(quantity.amount, unitValue.amount);
    expect(importe.writtenScale).toBe(6);
    expect(typeof importe.amount).toBe("string");
    expect(MoneyService.compare(importe, captured("21"))).toBe(0);

    const bounds = anexoBounds("10.50", "2.0");
    const stored = new Decimal(importe.amount);
    expect(stored.gte(bounds.lower)).toBe(true);
    expect(stored.lte(bounds.upper)).toBe(true);
  });

  it("un number de JavaScript no entra al cálculo", () => {
    expect(() => MoneyService.acceptCaptured(10.5 as unknown as string)).toThrow(AppError);
    expect(() => MoneyService.multiplyCaptured(10.5 as unknown as string, "2.0")).toThrow(AppError);
    expect(() => MoneyService.multiplyCaptured("10.50", 2 as unknown as string)).toThrow(AppError);
    expect(() => MoneyService.compute(21 as unknown as string)).toThrow(AppError);
    expect(() =>
      MoneyService.add(
        { amount: 10.5 as unknown as string, writtenScale: 1 },
        captured("1"),
      ),
    ).toThrow(AppError);
  });

  it("la captura negativa se rechaza", () => {
    expect(() => MoneyService.acceptCaptured("-1")).toThrow(AppError);
    expect(() => MoneyService.acceptCaptured("-0.01")).toThrow(AppError);
    expect(() => MoneyService.multiplyCaptured("-1", "2")).toThrow(AppError);
    expect(() => MoneyService.multiplyCaptured("1", "-2")).toThrow(AppError);
  });

  it("la división entre cero se rechaza", () => {
    expect(() => MoneyService.divide(captured("10.50"), captured("0"))).toThrow(AppError);
    expect(() => MoneyService.divide(captured("1"), captured("0.00"))).toThrow(AppError);
  });

  it("absorbResidual rechaza una salida mayor que la existencia restante", () => {
    expect(() =>
      MoneyService.absorbResidual({
        remainingQty: captured("2.0"),
        remainingValue: captured("10.50"),
        outboundQty: captured("2.1"),
      }),
    ).toThrow(AppError);
  });

  it("absorbResidual entrega el residual cuando la salida agota la existencia", () => {
    const residual = MoneyService.absorbResidual({
      remainingQty: captured("2.0"),
      remainingValue: captured("10.50"),
      outboundQty: captured("2.0"),
    });
    expect(residual.writtenScale).toBe(6);
    expect(MoneyService.compare(residual, captured("10.50"))).toBe(0);
  });

  it("absorbResidual no inventa costeo cuando la salida es parcial", () => {
    expect(() =>
      MoneyService.absorbResidual({
        remainingQty: captured("5"),
        remainingValue: captured("10.50"),
        outboundQty: captured("2"),
      }),
    ).toThrow(AppError);
  });

  it("suma, resta, división, total y texto inválido siguen la regla de dinero", () => {
    const sum = MoneyService.add(captured("10.50"), captured("2.0"));
    expect(sum).toEqual({ amount: "12.50", writtenScale: 2 });

    const difference = MoneyService.subtract(captured("1.00"), captured("2.50"));
    expect(difference).toEqual({ amount: "-1.50", writtenScale: 2 });

    const quotient = MoneyService.divide(captured("1"), captured("3"));
    expect(quotient.writtenScale).toBe(6);
    expect(typeof quotient.amount).toBe("string");

    const total = MoneyService.roundTotalMxn([
      MoneyService.multiplyCaptured("10.50", "2.0"),
      MoneyService.multiplyCaptured("1.005", "1"),
    ]);
    expect(total).toBe("22.01");
    expect(typeof total).toBe("string");

    expect(() => MoneyService.acceptCaptured("10.1234567")).toThrow(AppError);
    expect(() => MoneyService.acceptCaptured("1e-2")).toThrow(AppError);
    expect(() => MoneyService.acceptCaptured("10,50")).toThrow(AppError);
  });
});

describe("moneda base y costeo abierto", () => {
  const sqlApp = appSql();
  const sqlMigrator = migratorSql();
  let tenantA = "";
  let userA = "";
  let tenantB = "";

  beforeAll(async () => {
    const a = await createTenantWithAdmin({
      rfc: rfcOf("MNA"),
      legalName: "Empresa Dinero A",
      adminLogin: "adminmna",
      adminName: "Admin Dinero A",
    });
    const b = await createTenantWithAdmin({
      rfc: rfcOf("MNB"),
      legalName: "Empresa Dinero B",
      adminLogin: "adminmnb",
      adminName: "Admin Dinero B",
    });
    tenantA = a.tenantId;
    userA = a.adminUserId;
    tenantB = b.tenantId;
  });

  afterAll(async () => {
    await sqlApp.end({ timeout: 5 });
    await sqlMigrator.end({ timeout: 5 });
    await closeDb();
    await closeValkey();
  });

  it("costing_policy permanece nulo y la moneda base sigue en tenant_settings", async () => {
    await sqlApp.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${userA}, true)`;
      await tx`select set_config('app.tenant_id', ${tenantA}, true)`;
      const rows = await tx<{
        currency_code: string;
        exchange_rate: string;
        costing_policy: string | null;
      }[]>`
        select currency_code, exchange_rate::text as exchange_rate, costing_policy
        from tenant_settings
      `;
      expect(rows).toHaveLength(1);
      expect(rows[0]?.currency_code).toBe("MXN");
      expect(rows[0]?.exchange_rate).toBe("1.000000");
      expect(rows[0]?.costing_policy).toBeNull();
    });
  });

  it("Empresa A no lee tenant_settings de Empresa B", async () => {
    await sqlApp.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${userA}, true)`;
      await tx`select set_config('app.tenant_id', ${tenantA}, true)`;
      const rows = await tx<{ tenant_id: string }[]>`
        select tenant_id from tenant_settings
      `;
      expect(rows.map((row) => row.tenant_id)).toEqual([tenantA]);
      expect(rows.some((row) => row.tenant_id === tenantB)).toBe(false);
    });
  });
});
