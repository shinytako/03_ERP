import { AppError } from "../http/errors.ts";
import type { ImportReport } from "./types.ts";

export class ImportRejectedError extends AppError {
  readonly report: ImportReport;

  constructor(report: ImportReport, message = "El archivo tiene errores y no se insertó ninguna fila.") {
    super(400, "bad_request", message);
    this.report = report;
  }
}
