export type ShellNavItem = {
  href: (tenantId: string) => string;
  label: string;
  /** Con una lista, basta tener uno de los permisos. */
  permission: string | readonly string[];
  moduleKey?: string;
  exact?: boolean;
  /** Solo presentación: agrupa el ítem en el menú Sistema. */
  group?: "system";
};

export const SHELL_NAV: ShellNavItem[] = [
  {
    href: (tenantId) => `/t/${tenantId}`,
    label: "Inicio",
    permission: "core.session.use",
    exact: true,
  },
  {
    href: (tenantId) => `/t/${tenantId}/company`,
    label: "Empresa",
    permission: "core.company.configure",
    group: "system",
  },
  {
    href: (tenantId) => `/t/${tenantId}/branches`,
    label: "Sucursales",
    permission: "core.branches.manage",
    group: "system",
  },
  {
    href: (tenantId) => `/t/${tenantId}/users`,
    label: "Cuentas",
    permission: "core.users.manage",
    group: "system",
  },
  {
    href: (tenantId) => `/t/${tenantId}/roles`,
    label: "Roles",
    permission: "core.roles.manage",
    group: "system",
  },
  {
    href: (tenantId) => `/t/${tenantId}/modules`,
    label: "Módulos",
    permission: "core.modules.manage",
    group: "system",
  },
  {
    href: (tenantId) => `/t/${tenantId}/folio-series`,
    label: "Series de folios",
    permission: "core.folios.manage",
    group: "system",
  },
  {
    href: (tenantId) => `/t/${tenantId}/audit`,
    label: "Bitácora",
    permission: "core.audit.read",
    group: "system",
  },
  {
    href: (tenantId) => `/t/${tenantId}/parties`,
    label: "Terceros",
    permission: "partners.parties.read",
    moduleKey: "partners",
  },
  {
    href: (tenantId) => `/t/${tenantId}/catalog`,
    label: "Productos/Servicios",
    permission: "catalog.items.read",
    moduleKey: "catalog",
  },
  {
    href: (tenantId) => `/t/${tenantId}/inventory`,
    label: "Almacén",
    permission: [
      "inventory.warehouses.read",
      "inventory.reasons.read",
      "inventory.movements.read",
      "inventory.kardex.read",
    ],
    moduleKey: "inventory",
  },
  {
    href: (tenantId) => `/t/${tenantId}/field-service`,
    label: "Servicio técnico",
    permission: [
      "field_service.orders.read",
      "field_service.orders.read_all",
      "field_service.reports.read",
      "field_service.days.read",
      "field_service.reconciliation.read",
    ],
    moduleKey: "field_service",
  },
  {
    href: (tenantId) => `/t/${tenantId}/repairs`,
    label: "Reparaciones",
    permission: ["repairs.orders.read", "repairs.reports.read", "repairs.reconciliation.read"],
    moduleKey: "repairs",
  },
  {
    href: (tenantId) => `/t/${tenantId}/manufacturing`,
    label: "Fabricaciones",
    permission: ["manufacturing.orders.read", "manufacturing.reconciliation.read"],
    moduleKey: "manufacturing",
  },
];

export function visibleNav(
  permissions: string[],
  modules: Array<{ moduleKey: string; status: string }> = [],
): ShellNavItem[] {
  return SHELL_NAV.filter((item) => {
    const accepted = typeof item.permission === "string" ? [item.permission] : item.permission;
    if (!accepted.some((permission) => permissions.includes(permission))) {
      return false;
    }
    if (!item.moduleKey || item.moduleKey === "core") {
      return true;
    }
    return modules.some(
      (module) => module.moduleKey === item.moduleKey && module.status === "activo",
    );
  });
}

export function isNavActive(pathname: string, href: string, exact?: boolean): boolean {
  if (exact) {
    return pathname === href;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isSystemNavItem(item: ShellNavItem): boolean {
  return item.group === "system";
}
