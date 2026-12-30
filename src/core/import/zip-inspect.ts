import { createRequire } from "node:module";
import type { Readable } from "node:stream";
import {
  IMPORT_MAX_COMPRESSION_RATIO,
  IMPORT_MAX_ENTRY_UNCOMPRESSED_BYTES,
  IMPORT_MAX_UNCOMPRESSED_BYTES,
  IMPORT_MAX_ZIP_ENTRIES,
} from "./limits.ts";
import type { ImportRowError } from "./types.ts";

const require = createRequire(import.meta.url);
const yauzl = require("yauzl") as typeof import("yauzl");

function fileError(code: string, message: string): ImportRowError {
  return { row: 0, code, message };
}

function isUnsafePath(fileName: string): boolean {
  const normalized = fileName.replaceAll("\\", "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) {
    return true;
  }
  return normalized.split("/").some((part) => part === "..");
}

async function readEntryBytes(
  zipfile: import("yauzl").ZipFile,
  entry: import("yauzl").Entry,
  remainingBudget: number,
): Promise<Buffer> {
  const stream = await new Promise<Readable>((resolve, reject) => {
    zipfile.openReadStream(entry, (error, opened) => {
      if (error || !opened) {
        reject(error ?? new Error("No se pudo leer una parte del archivo."));
        return;
      }
      resolve(opened);
    });
  });

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const piece = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += piece.length;
    if (total > IMPORT_MAX_ENTRY_UNCOMPRESSED_BYTES || total > remainingBudget) {
      stream.destroy();
      throw new Error("entry_too_large");
    }
    chunks.push(piece);
  }
  return Buffer.concat(chunks);
}

function nextEntry(zipfile: import("yauzl").ZipFile): Promise<import("yauzl").Entry | null> {
  return new Promise((resolve, reject) => {
    const onEntry = (entry: import("yauzl").Entry) => {
      cleanup();
      resolve(entry);
    };
    const onEnd = () => {
      cleanup();
      resolve(null);
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      zipfile.off("entry", onEntry);
      zipfile.off("end", onEnd);
      zipfile.off("error", onError);
    };
    zipfile.on("entry", onEntry);
    zipfile.on("end", onEnd);
    zipfile.on("error", onError);
    zipfile.readEntry();
  });
}

export async function inspectXlsxZip(bytes: Buffer): Promise<ImportRowError[]> {
  const errors: ImportRowError[] = [];
  let zipfile: import("yauzl").ZipFile;
  try {
    zipfile = await new Promise((resolve, reject) => {
      yauzl.fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true }, (error, opened) => {
        if (error || !opened) {
          reject(error ?? new Error("zip"));
          return;
        }
        resolve(opened);
      });
    });
  } catch {
    return [fileError("not_xlsx", "El archivo no es un libro .xlsx válido.")];
  }

  const names = new Set<string>();
  let entryCount = 0;
  let uncompressedTotal = 0;
  let contentTypes = "";

  try {
    for (;;) {
      const entry = await nextEntry(zipfile);
      if (!entry) {
        break;
      }
      entryCount += 1;
      if (entryCount > IMPORT_MAX_ZIP_ENTRIES) {
        errors.push(fileError("zip_entries", "El archivo supera el máximo de partes internas."));
        break;
      }
      if (isUnsafePath(entry.fileName)) {
        errors.push(fileError("zip_path", "El archivo contiene una ruta interna no permitida."));
        break;
      }
      const lower = entry.fileName.replaceAll("\\", "/").toLowerCase();
      names.add(lower);
      if (lower === "xl/vbaproject.bin" || lower.endsWith("/vbaproject.bin")) {
        errors.push(fileError("macros", "El archivo contiene macros y se rechaza completo."));
      }
      if (lower.startsWith("xl/externallinks/")) {
        errors.push(fileError("external_links", "El archivo contiene vínculos externos y se rechaza completo."));
      }
      if (entry.uncompressedSize > IMPORT_MAX_ENTRY_UNCOMPRESSED_BYTES) {
        errors.push(fileError("zip_bomb", "El archivo se rechaza por tamaño descomprimido."));
        break;
      }
      if (
        entry.compressedSize > 0 &&
        entry.uncompressedSize / entry.compressedSize > IMPORT_MAX_COMPRESSION_RATIO
      ) {
        errors.push(fileError("zip_bomb", "El archivo se rechaza por razón de compresión."));
        break;
      }

      const remaining = IMPORT_MAX_UNCOMPRESSED_BYTES - uncompressedTotal;
      const content = await readEntryBytes(zipfile, entry, remaining);
      uncompressedTotal += content.length;
      if (uncompressedTotal > IMPORT_MAX_UNCOMPRESSED_BYTES) {
        errors.push(fileError("zip_bomb", "El archivo se rechaza por tamaño descomprimido."));
        break;
      }
      if (bytes.length > 0 && uncompressedTotal / bytes.length > IMPORT_MAX_COMPRESSION_RATIO) {
        errors.push(fileError("zip_bomb", "El archivo se rechaza por razón de compresión."));
        break;
      }
      if (lower === "[content_types].xml") {
        contentTypes = content.toString("utf8").toLowerCase();
      }
    }
  } catch (error) {
    zipfile.close();
    if (error instanceof Error && error.message === "entry_too_large") {
      return [fileError("zip_bomb", "El archivo se rechaza por tamaño descomprimido.")];
    }
    return [fileError("not_xlsx", "El archivo no es un libro .xlsx válido.")];
  }

  zipfile.close();

  if (!names.has("[content_types].xml") || !names.has("xl/workbook.xml")) {
    errors.push(fileError("not_xlsx", "El archivo no es un libro .xlsx válido."));
  }
  if (contentTypes.includes("macroenabled") || contentTypes.includes("vbaproject")) {
    errors.push(fileError("macros", "El archivo contiene macros y se rechaza completo."));
  }
  return errors;
}
