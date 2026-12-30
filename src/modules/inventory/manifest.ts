export const INVENTORY_MODULE_KEY = "inventory";

export const INVENTORY_SEED_REASONS = [
  { code: "0001", name: "Venta" },
  { code: "0002", name: "Compra" },
  { code: "0003", name: "Consumo" },
  { code: "0004", name: "Corrección de inventario" },
] as const;

export const INVENTORY_DOCUMENT_TYPES = {
  entrada: "inventory_in",
  salida: "inventory_out",
  ajuste: "inventory_adjustment",
  "contra-movimiento": "inventory_reversal",
} as const;
