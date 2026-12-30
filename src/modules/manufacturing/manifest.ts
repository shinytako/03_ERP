export const MANUFACTURING_MODULE_KEY = "manufacturing";

/** Origen de un movimiento en Almacén. Es el mismo nombre que la llave del módulo. */
export const MANUFACTURING_ORIGIN_TYPE = "manufacturing";

export const MANUFACTURING_DOCUMENT_TYPES = {
  order: "manufacturing_order",
  report: "manufacturing_report",
} as const;
