export const SEED_ROLES = [
  { code: "company_admin", name: "Administración de la empresa" },
  { code: "captura", name: "Captura" },
  { code: "almacen", name: "Almacén" },
  { code: "tecnico_campo", name: "Técnico de campo" },
  { code: "solo_lectura", name: "Solo lectura" },
] as const;

export const ADMIN_PERMISSIONS = [
  "core.session.use",
  "core.company.configure",
  "core.branches.manage",
  "core.folios.manage",
  "core.modules.manage",
  "core.roles.manage",
  "core.users.manage",
  "core.users.reset_password",
  "core.audit.read",
  "partners.parties.read",
  "partners.parties.draft",
  "partners.parties.edit",
  "partners.parties.confirm",
  "partners.parties.discard",
  "partners.parties.void",
  "partners.parties.import",
  "catalog.items.read",
  "catalog.items.draft",
  "catalog.items.edit",
  "catalog.items.confirm",
  "catalog.items.discard",
  "catalog.items.void",
  "catalog.items.import",
  "catalog.units.manage",
  "catalog.classifications.manage",
  "inventory.warehouses.read",
  "inventory.warehouses.manage",
  "inventory.reasons.read",
  "inventory.reasons.manage",
  "inventory.movements.read",
  "inventory.movements.draft",
  "inventory.movements.confirm",
  "inventory.movements.discard",
  "inventory.movements.void",
  "inventory.kardex.read",
  "field_service.orders.read",
  "field_service.orders.read_all",
  "field_service.orders.draft",
  "field_service.orders.confirm",
  "field_service.orders.discard",
  "field_service.orders.void",
  "field_service.orders.assign",
  "field_service.reports.read",
  "field_service.reports.draft",
  "field_service.reports.confirm",
  "field_service.reports.discard",
  "field_service.reports.void",
  "field_service.days.read",
  "field_service.days.draft",
  "field_service.days.confirm",
  "field_service.days.discard",
  "field_service.days.void",
  "field_service.days.review",
  "field_service.reconciliation.read",
  "repairs.orders.read",
  "repairs.orders.draft",
  "repairs.orders.confirm",
  "repairs.orders.discard",
  "repairs.orders.void",
  "repairs.reports.read",
  "repairs.reports.draft",
  "repairs.reports.confirm",
  "repairs.reports.discard",
  "repairs.reports.void",
  "repairs.deliveries.confirm",
  "repairs.deliveries.void",
  "repairs.reconciliation.read",
  "manufacturing.orders.read",
  "manufacturing.orders.draft",
  "manufacturing.orders.confirm",
  "manufacturing.orders.discard",
  "manufacturing.orders.void",
  "manufacturing.reports.read",
  "manufacturing.reports.draft",
  "manufacturing.reports.confirm",
  "manufacturing.reports.discard",
  "manufacturing.reports.void",
  "manufacturing.reconciliation.read",
] as const;

export const SESSION_ONLY_PERMISSIONS = ["core.session.use"] as const;

export const CAPTURA_PERMISSIONS = [
  "core.session.use",
  "partners.parties.read",
  "partners.parties.draft",
  "catalog.items.read",
  "catalog.items.draft",
  "inventory.warehouses.read",
  "inventory.reasons.read",
  "inventory.movements.read",
  "inventory.movements.draft",
  "field_service.orders.read_all",
  "field_service.orders.draft",
  "field_service.reports.read",
  "repairs.orders.read",
  "repairs.orders.draft",
  "repairs.reports.read",
  "repairs.reports.draft",
  "manufacturing.orders.read",
  "manufacturing.orders.draft",
  "manufacturing.reports.read",
  "manufacturing.reports.draft",
] as const;

export const PARTNERS_READ_PERMISSIONS = [
  "core.session.use",
  "partners.parties.read",
  "catalog.items.read",
] as const;

export const ALMACEN_PERMISSIONS = [
  ...PARTNERS_READ_PERMISSIONS,
  "inventory.warehouses.read",
  "inventory.reasons.read",
  "inventory.movements.read",
  "inventory.movements.draft",
  "inventory.movements.confirm",
  "inventory.movements.discard",
  "inventory.movements.void",
  "inventory.kardex.read",
] as const;

export const TECNICO_CAMPO_PERMISSIONS = [
  ...PARTNERS_READ_PERMISSIONS,
  "inventory.warehouses.read",
  "inventory.kardex.read",
  "field_service.orders.read",
  "field_service.reports.read",
  "field_service.reports.draft",
  "field_service.reports.confirm",
  "field_service.reports.discard",
] as const;

export const SOLO_LECTURA_PERMISSIONS = [
  ...PARTNERS_READ_PERMISSIONS,
  "inventory.warehouses.read",
  "inventory.reasons.read",
  "inventory.movements.read",
  "inventory.kardex.read",
  "field_service.orders.read_all",
  "field_service.reports.read",
  "field_service.days.read",
  "field_service.reconciliation.read",
  "repairs.orders.read",
  "repairs.reports.read",
  "repairs.reconciliation.read",
  "manufacturing.orders.read",
  "manufacturing.reports.read",
  "manufacturing.reconciliation.read",
] as const;

export function seedPermissionsForRole(roleCode: string): readonly string[] {
  if (roleCode === "company_admin") {
    return ADMIN_PERMISSIONS;
  }
  if (roleCode === "captura") {
    return CAPTURA_PERMISSIONS;
  }
  if (roleCode === "almacen") {
    return ALMACEN_PERMISSIONS;
  }
  if (roleCode === "tecnico_campo") {
    return TECNICO_CAMPO_PERMISSIONS;
  }
  if (roleCode === "solo_lectura") {
    return SOLO_LECTURA_PERMISSIONS;
  }
  return SESSION_ONLY_PERMISSIONS;
}

export const MODULE_KEYS = [
  "core",
  "partners",
  "catalog",
  "inventory",
  "field_service",
  "repairs",
  "manufacturing",
] as const;
