export const FIELD_SERVICE_MODULE_KEY = "field_service";

export const FIELD_SERVICE_DOCUMENT_TYPES = {
  order: "field_service_order",
  report: "field_service_report",
  dayLoad: "field_service_day_load",
} as const;

/** Días hacia atrás que admite la fecha del hecho al confirmar (SPEC §3.12, regla 14). */
export const OCCURRED_WINDOW_DAYS = 7;

/** Meses entre avisos de saldos (SPEC §3.12, regla 27). */
export const REVIEW_MONTHS = 3;

export const NO_DAYS_MESSAGE =
  "Este cliente no tiene días de servicio disponibles. Pide a Administración que cargue días.";
