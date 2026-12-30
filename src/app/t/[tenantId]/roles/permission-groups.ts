export type PermissionItem = { code: string; description: string };

export type PermissionGroup = {
  moduleKey: string;
  label: string;
  items: PermissionItem[];
};

export const PERMISSION_MODULE_ORDER = [
  "core",
  "partners",
  "catalog",
  "inventory",
  "field_service",
  "repairs",
  "manufacturing",
] as const;

export const PERMISSION_MODULE_LABELS: Record<(typeof PERMISSION_MODULE_ORDER)[number], string> = {
  core: "Núcleo",
  partners: "Terceros",
  catalog: "Productos/Servicios",
  inventory: "Almacén",
  field_service: "Servicio técnico",
  repairs: "Reparaciones",
  manufacturing: "Fabricaciones",
};

function moduleKeyOf(code: string): string {
  const [moduleKey] = code.split(".");
  return moduleKey || "otros";
}

function labelOf(moduleKey: string): string {
  if (moduleKey in PERMISSION_MODULE_LABELS) {
    return PERMISSION_MODULE_LABELS[moduleKey as keyof typeof PERMISSION_MODULE_LABELS];
  }
  return moduleKey === "otros" ? "Otros" : moduleKey;
}

export function groupPermissionsByModule(permissions: PermissionItem[]): PermissionGroup[] {
  const buckets = new Map<string, PermissionItem[]>();
  for (const permission of permissions) {
    const moduleKey = moduleKeyOf(permission.code);
    const items = buckets.get(moduleKey) ?? [];
    items.push(permission);
    buckets.set(moduleKey, items);
  }

  const groups: PermissionGroup[] = [];
  for (const moduleKey of PERMISSION_MODULE_ORDER) {
    const items = buckets.get(moduleKey);
    if (!items?.length) {
      continue;
    }
    groups.push({ moduleKey, label: labelOf(moduleKey), items });
    buckets.delete(moduleKey);
  }

  for (const moduleKey of [...buckets.keys()].sort((left, right) => left.localeCompare(right))) {
    groups.push({
      moduleKey,
      label: labelOf(moduleKey),
      items: buckets.get(moduleKey) ?? [],
    });
  }

  return groups;
}

export function togglePermission(selected: string[], code: string, checked: boolean): string[] {
  if (checked) {
    return selected.includes(code) ? selected : [...selected, code];
  }
  return selected.filter((item) => item !== code);
}

export function toggleModulePermissions(
  selected: string[],
  codes: string[],
  checked: boolean,
): string[] {
  if (checked) {
    return [...new Set([...selected, ...codes])];
  }
  const remove = new Set(codes);
  return selected.filter((code) => !remove.has(code));
}

export function moduleSelectionState(
  selected: string[],
  codes: string[],
): { checked: boolean; indeterminate: boolean } {
  const selectedCount = codes.filter((code) => selected.includes(code)).length;
  return {
    checked: codes.length > 0 && selectedCount === codes.length,
    indeterminate: selectedCount > 0 && selectedCount < codes.length,
  };
}
