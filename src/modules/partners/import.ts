import { sql } from "drizzle-orm";
import { z } from "zod";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { isValidRfc, normalizeRfc } from "@/core/identity/normalize";
import { uuidv7 } from "@/core/ids";
import { ModuleRegistryService } from "@/core/modules/registry";
import type { ImportRowError, ParsedSheet } from "@/core/import/types";
import { isRowEmpty } from "@/core/import/cell-text";
import { PARTNERS_MODULE_KEY } from "./manifest";
import { GENERIC_RFC_EXTRANJERO, GENERIC_RFC_NACIONAL } from "./permissions";
import { isGenericRfc } from "./rfc";

const partnerRowSchema = z.object({
  displayName: z.string().trim().min(1),
  personType: z.enum(["fisica", "moral"]),
  rfc: z.string().min(1),
});

const HEADERS = ["nombre o razón social", "tipo de persona", "rfc"] as const;

export type PartnerImportRow = {
  row: number;
  displayName: string;
  personType: "fisica" | "moral";
  rfc: string;
};

function headerIndex(header: Array<string | null>, expected: string): number {
  return header.findIndex((cell) => (cell ?? "").trim().toLowerCase() === expected);
}

function parsePersonType(value: string | null): "fisica" | "moral" | null {
  const normalized = (value ?? "").trim().toLowerCase();
  if (normalized === "física" || normalized === "fisica") {
    return "fisica";
  }
  if (normalized === "moral") {
    return "moral";
  }
  return null;
}

export function validatePartnerSheet(sheet: ParsedSheet): {
  rows: PartnerImportRow[];
  errors: ImportRowError[];
} {
  const errors: ImportRowError[] = [];
  const header = sheet.rows[0] ?? [];
  const nameIdx = headerIndex(header, HEADERS[0]);
  const typeIdx = headerIndex(header, HEADERS[1]);
  const rfcIdx = headerIndex(header, HEADERS[2]);
  if (nameIdx < 0 || typeIdx < 0 || rfcIdx < 0) {
    return {
      rows: [],
      errors: [
        {
          row: 1,
          code: "headers",
          message: "La plantilla debe traer Nombre o razón social, Tipo de persona y RFC.",
        },
      ],
    };
  }

  const rows: PartnerImportRow[] = [];
  const seen = new Map<string, number>();
  sheet.rows.slice(1).forEach((raw, index) => {
    const rowNumber = index + 2;
    if (isRowEmpty(raw)) {
      return;
    }
    const displayName = (raw[nameIdx] ?? "").trim();
    const personType = parsePersonType(raw[typeIdx] ?? null);
    const rfcRaw = raw[rfcIdx];
    if (!displayName) {
      errors.push({
        row: rowNumber,
        column: "Nombre o razón social",
        code: "required",
        message: "El nombre o razón social es obligatorio.",
      });
    }
    if (!personType) {
      errors.push({
        row: rowNumber,
        column: "Tipo de persona",
        code: "invalid_type",
        message: "El tipo de persona debe ser Física o Moral.",
      });
    }
    if (!rfcRaw) {
      errors.push({
        row: rowNumber,
        column: "RFC",
        code: "required",
        message: "El RFC es obligatorio en la importación.",
      });
      return;
    }
    const rfc = normalizeRfc(rfcRaw);
    if (!isValidRfc(rfc)) {
      errors.push({
        row: rowNumber,
        column: "RFC",
        code: "invalid_rfc",
        message: "El RFC no es válido.",
      });
      return;
    }
    if (!isGenericRfc(rfc)) {
      const previous = seen.get(rfc);
      if (previous) {
        errors.push({
          row: rowNumber,
          column: "RFC",
          code: "duplicate",
          message: "El RFC capturado está duplicado en el archivo.",
        });
      } else {
        seen.set(rfc, rowNumber);
      }
    }
    if (displayName && personType) {
      const parsed = partnerRowSchema.safeParse({ displayName, personType, rfc });
      if (!parsed.success) {
        errors.push({
          row: rowNumber,
          code: "invalid_row",
          message: "La fila no cumple el esquema de la plantilla.",
        });
      } else {
        rows.push({ row: rowNumber, displayName, personType, rfc });
      }
    }
  });

  return { rows, errors };
}

export async function validatePartnersAgainstDb(
  tx: TenantTx,
  context: TenantContext,
  rows: PartnerImportRow[],
): Promise<ImportRowError[]> {
  if (!(await ModuleRegistryService.isActive(tx, context, PARTNERS_MODULE_KEY))) {
    return [{ row: 0, code: "module", message: "Ese módulo no está activo." }];
  }
  const errors: ImportRowError[] = [];
  for (const row of rows) {
    if (isGenericRfc(row.rfc)) {
      continue;
    }
    const existing = await tx.execute<{ id: string }>(sql`
      select id from parties
      where tenant_id = ${context.tenantId}::uuid
        and rfc = ${row.rfc}
        and rfc_source = 'capturado'
        and rfc not in ('XAXX010101000', 'XEXX010101000')
      limit 1
    `);
    if (existing[0]) {
      errors.push({
        row: row.row,
        column: "RFC",
        code: "duplicate",
        message: "El RFC capturado ya existe en esta empresa.",
      });
    }
  }
  return errors;
}

export async function insertImportedParties(
  tx: TenantTx,
  context: TenantContext,
  rows: PartnerImportRow[],
): Promise<number> {
  for (const row of rows) {
    const id = uuidv7();
    const generic = isGenericRfc(row.rfc);
    const rfcSource = generic ? "generico" : "capturado";
    const rfcOrigin = !generic
      ? null
      : row.rfc === GENERIC_RFC_NACIONAL
        ? "nacional"
        : row.rfc === GENERIC_RFC_EXTRANJERO
          ? "extranjero"
          : null;
    await tx.execute(sql`
      insert into parties (
        id, tenant_id, display_name, person_type, rfc, rfc_source, rfc_origin, status,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${row.displayName},
        ${row.personType},
        ${row.rfc},
        ${rfcSource},
        ${rfcOrigin},
        'confirmado',
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
  }
  return rows.length;
}
