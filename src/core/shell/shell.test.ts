import { describe, expect, it } from "vitest";
import { splitTracking, trackingMessage } from "./errors.ts";
import { formatDateTime, formatInteger } from "./format.ts";
import { isNavActive, isSystemNavItem, visibleNav } from "./nav.ts";

describe("forma compartida", () => {
  it("el error visible incluye el mensaje y el código de rastreo", () => {
    const text = trackingMessage(
      { error: { message: "No tienes permiso.", request_id: "req-123" } },
      "Falló.",
    );
    expect(text).toBe("No tienes permiso. Código de rastreo: req-123");
    expect(splitTracking(text)).toEqual({
      message: "No tienes permiso.",
      requestId: "req-123",
    });
  });

  it("la navegación solo muestra pantallas con permiso y no incluye selector de empresa", () => {
    const items = visibleNav(["core.session.use", "core.branches.manage"]);
    expect(items.map((item) => item.label)).toEqual(["Inicio", "Sucursales"]);
    expect(items.some((item) => item.label.toLowerCase().includes("empresa") && item.permission !== "core.company.configure")).toBe(
      false,
    );
    expect(visibleNav(["core.session.use"]).some((item) => item.href("t1").includes("company"))).toBe(false);
    expect(
      visibleNav(["core.session.use", "partners.parties.read"], [
        { moduleKey: "partners", status: "inactivo" },
      ]).some((item) => item.label === "Terceros"),
    ).toBe(false);
    expect(
      visibleNav(["core.session.use", "partners.parties.read"], [
        { moduleKey: "partners", status: "activo" },
      ]).some((item) => item.label === "Terceros"),
    ).toBe(true);
    expect(
      visibleNav(["core.session.use", "catalog.items.read"], [
        { moduleKey: "catalog", status: "inactivo" },
      ]).some((item) => item.label === "Productos/Servicios"),
    ).toBe(false);
    expect(
      visibleNav(["core.session.use", "catalog.items.read"], [
        { moduleKey: "catalog", status: "activo" },
      ]).some((item) => item.label === "Productos/Servicios"),
    ).toBe(true);
  });

  it("Almacén aparece con cualquiera de sus permisos de lectura y solo con el módulo activo", () => {
    const shows = (permissions: string[], status: string) =>
      visibleNav(permissions, [{ moduleKey: "inventory", status }]).some(
        (item) => item.label === "Almacén",
      );
    expect(shows(["core.session.use", "inventory.kardex.read"], "activo")).toBe(true);
    expect(shows(["core.session.use", "inventory.reasons.read"], "activo")).toBe(true);
    expect(shows(["core.session.use", "inventory.kardex.read"], "inactivo")).toBe(false);
    expect(shows(["core.session.use", "inventory.movements.draft"], "activo")).toBe(false);
  });

  it("Sistema agrupa solo las pantallas de administración, sin cambiar permisos", () => {
    const admin = visibleNav([
      "core.session.use",
      "core.company.configure",
      "core.branches.manage",
      "core.users.manage",
      "core.roles.manage",
      "core.modules.manage",
      "core.folios.manage",
      "core.audit.read",
    ]);
    expect(admin.filter(isSystemNavItem).map((item) => item.label)).toEqual([
      "Empresa",
      "Sucursales",
      "Cuentas",
      "Roles",
      "Módulos",
      "Series de folios",
      "Bitácora",
    ]);
    expect(admin.filter((item) => !isSystemNavItem(item)).map((item) => item.label)).toEqual(["Inicio"]);
    expect(visibleNav(["core.session.use"]).some(isSystemNavItem)).toBe(false);
    expect(
      visibleNav(["core.session.use", "core.branches.manage"]).filter(isSystemNavItem).map((item) => item.label),
    ).toEqual(["Sucursales"]);
  });

  it("el inicio queda activo solo en la ruta exacta", () => {
    expect(isNavActive("/t/abc", "/t/abc", true)).toBe(true);
    expect(isNavActive("/t/abc/branches", "/t/abc", true)).toBe(false);
    expect(isNavActive("/t/abc/branches", "/t/abc/branches")).toBe(true);
  });

  it("fechas y números usan es-MX y America/Mexico_City", () => {
    const formatted = formatDateTime("2026-12-22T18:00:00.000Z");
    expect(formatted).toMatch(/2026/);
    expect(formatInteger(1000)).toBe((1000).toLocaleString("es-MX"));
  });
});
