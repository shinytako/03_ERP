import readXlsxFile from "read-excel-file/node";
import { IMPORT_MAX_DATA_ROWS, IMPORT_MAX_SHEETS } from "./limits.ts";
import { cellToText, isRowEmpty } from "./cell-text.ts";
import type { ImportRowError, ParsedSheet, WorkerResult } from "./types.ts";

function fileError(code: string, message: string): ImportRowError {
  return { row: 0, code, message };
}

function isInstructionSheet(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return normalized === "instrucciones" || normalized === "instructions";
}

export async function parseXlsxBuffer(bytes: Buffer): Promise<WorkerResult> {
  let sheets;
  try {
    sheets = await readXlsxFile(bytes, {
      parseNumber: (text) => text,
    });
  } catch {
    return {
      ok: false,
      rowCount: 0,
      errors: [fileError("not_xlsx", "El archivo no se pudo abrir como libro.")],
    };
  }

  if (sheets.length === 0 || sheets.length > IMPORT_MAX_SHEETS) {
    return {
      ok: false,
      rowCount: 0,
      errors: [fileError("sheet_limit", "El archivo supera el máximo de hojas permitido.")],
    };
  }

  const parsed: ParsedSheet[] = sheets.map((sheet) => ({
    name: sheet.sheet,
    rows: sheet.data.map((row) =>
      row.map((cell) => {
        try {
          return cellToText(cell);
        } catch {
          return "__numeric_unparsed__";
        }
      }),
    ),
  }));

  const dataSheets = parsed.filter((sheet) => !isInstructionSheet(sheet.name));
  if (dataSheets.length !== 1) {
    return {
      ok: false,
      rowCount: 0,
      errors: [fileError("sheet_limit", "El archivo debe traer una sola hoja de datos.")],
    };
  }

  const dataSheet = dataSheets[0]!;
  const dataRows = dataSheet.rows.slice(1).filter((row) => !isRowEmpty(row));
  if (dataRows.length > IMPORT_MAX_DATA_ROWS) {
    return {
      ok: false,
      rowCount: dataRows.length,
      errors: [fileError("row_limit", "El archivo supera el máximo de filas de datos.")],
    };
  }

  if (dataSheet.rows.some((row) => row.includes("__numeric_unparsed__"))) {
    return {
      ok: false,
      rowCount: dataRows.length,
      errors: [fileError("numeric_parse", "Una celda numérica no se leyó como texto.")],
    };
  }

  return { ok: true, sheets: parsed, dataSheet };
}
