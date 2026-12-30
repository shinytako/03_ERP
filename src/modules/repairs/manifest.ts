export const REPAIRS_MODULE_KEY = "repairs";

/** Origen de un movimiento en Almacén. No es la llave del módulo y no se unifican (SPEC-REPARACIONES). */
export const REPAIR_ORIGIN_TYPE = "repair";

export const REPAIR_DOCUMENT_TYPES = {
  order: "repair_order",
  report: "repair_report",
} as const;
