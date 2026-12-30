export const INVENTORY_PERMISSIONS = [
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
] as const;
