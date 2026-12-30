const BUILT_MODULES = new Set([
  "core",
  "partners",
  "catalog",
  "inventory",
  "field_service",
  "repairs",
  "manufacturing",
]);

/** Un módulo declarado que no esté aquí no se puede activar. */
export const BuiltModules = {
  has(moduleKey: string): boolean {
    return BUILT_MODULES.has(moduleKey);
  },
};
