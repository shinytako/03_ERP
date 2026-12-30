export const CATALOG_MODULE_KEY = "catalog";

export const CATALOG_SEED_UNITS = [
  { code: "PZA", name: "Pieza" },
  { code: "KG", name: "Kilogramo" },
  { code: "LT", name: "Litro" },
  { code: "SERV", name: "Servicio" },
] as const;

export const CATALOG_SEED_CLASSIFICATIONS = [
  { code: "GEN", name: "General", manufacturable: true },
] as const;
