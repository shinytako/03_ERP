export type ImportRowError = {
  row: number;
  column?: string;
  code: string;
  message: string;
};

export type ImportReport = {
  fileName: string;
  sha256: string;
  rowCount: number;
  errors: ImportRowError[];
};

export type ImportModuleKey = "partners" | "catalog";

export type ParsedSheet = {
  name: string;
  rows: Array<Array<string | null>>;
};

export type WorkerSuccess = {
  ok: true;
  sheets: ParsedSheet[];
  dataSheet: ParsedSheet;
};

export type WorkerFailure = {
  ok: false;
  errors: ImportRowError[];
  rowCount: number;
};

export type WorkerResult = WorkerSuccess | WorkerFailure;
