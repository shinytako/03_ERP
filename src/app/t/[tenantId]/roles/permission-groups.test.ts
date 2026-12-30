import { describe, expect, it } from "vitest";
import {
  groupPermissionsByModule,
  moduleSelectionState,
  toggleModulePermissions,
  togglePermission,
} from "./permission-groups.ts";

describe("agrupación de permisos por módulo", () => {
  it("agrupa las acciones por módulo en el orden del ERP y usa etiquetas en español", () => {
    const groups = groupPermissionsByModule([
      { code: "inventory.kardex.read", description: "Consultar existencias" },
      { code: "core.roles.manage", description: "Crear y editar roles" },
      { code: "partners.parties.read", description: "Consultar terceros" },
      { code: "core.session.use", description: "Entrar al shell" },
      { code: "catalog.items.read", description: "Consultar artículos" },
    ]);

    expect(groups.map((group) => group.label)).toEqual([
      "Núcleo",
      "Terceros",
      "Productos/Servicios",
      "Almacén",
    ]);
    expect(groups[0]?.items.map((item) => item.code)).toEqual([
      "core.roles.manage",
      "core.session.use",
    ]);
  });

  it("deja un módulo desconocido al final con su clave", () => {
    const groups = groupPermissionsByModule([
      { code: "future.docs.read", description: "Consultar documentos" },
      { code: "core.session.use", description: "Entrar al shell" },
    ]);
    expect(groups.map((group) => group.moduleKey)).toEqual(["core", "future"]);
    expect(groups[1]?.label).toBe("future");
  });

  it("marca o desmarca una acción y todas las de un módulo", () => {
    expect(togglePermission(["core.session.use"], "core.roles.manage", true)).toEqual([
      "core.session.use",
      "core.roles.manage",
    ]);
    expect(togglePermission(["core.session.use", "core.roles.manage"], "core.roles.manage", false)).toEqual([
      "core.session.use",
    ]);
    expect(
      toggleModulePermissions(["core.session.use"], ["partners.parties.read", "partners.parties.draft"], true),
    ).toEqual(["core.session.use", "partners.parties.read", "partners.parties.draft"]);
    expect(
      toggleModulePermissions(
        ["core.session.use", "partners.parties.read", "partners.parties.draft"],
        ["partners.parties.read", "partners.parties.draft"],
        false,
      ),
    ).toEqual(["core.session.use"]);
  });

  it("el casillero del módulo queda indeterminado si solo hay algunas acciones", () => {
    expect(moduleSelectionState(["partners.parties.read"], ["partners.parties.read", "partners.parties.draft"])).toEqual(
      { checked: false, indeterminate: true },
    );
    expect(
      moduleSelectionState(
        ["partners.parties.read", "partners.parties.draft"],
        ["partners.parties.read", "partners.parties.draft"],
      ),
    ).toEqual({ checked: true, indeterminate: false });
  });
});
