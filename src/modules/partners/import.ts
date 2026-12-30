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

export const PARTNER_IMPORT_HEADERS = [
  "rfc",
  "nombre o razón social",
  "tipo de persona",
  "tipo",
  "calle",
  "número exterior",
  "número interior",
  "colonia",
  "municipio",
  "estado",
  "país",
  "cp",
  "email",
  "teléfono",
  "whatsapp",
] as const;

const partnerRowSchema = z.object({
  displayName: z.string().trim().min(1),
  personType: z.enum(["fisica", "moral"]),
  origin: z.enum(["nacional", "extranjero"]),
  rfc: z.string().min(1),
});

export type PartnerImportRow = {
  row: number;
  displayName: string;
  personType: "fisica" | "moral";
  origin: "nacional" | "extranjero";
  rfc: string;
  street: string | null;
  exteriorNumber: string | null;
  interiorNumber: string | null;
  neighborhood: string | null;
  municipality: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
};

function headerIndex(header: Array<string | null>, expected: string): number {
  const aliases =
    expected === "número exterior"
      ? ["número exterior", "numero exterior", "no. exterior", "no exterior"]
      : expected === "número interior"
        ? ["número interior", "numero interior", "no. interior", "no interior"]
        : expected === "país"
          ? ["país", "pais"]
          : expected === "teléfono"
            ? ["teléfono", "telefono"]
            : expected === "nombre o razón social"
              ? ["nombre o razón social", "nombre o razon social", "nombre"]
              : [expected];
  return header.findIndex((cell) => aliases.includes((cell ?? "").trim().toLowerCase()));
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

function parseOrigin(value: string | null): "nacional" | "extranjero" | null {
  const normalized = (value ?? "").trim().toLowerCase();
  if (normalized === "nacional") {
    return "nacional";
  }
  if (normalized === "extranjero") {
    return "extranjero";
  }
  return null;
}

function optionalCell(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : null;
}

function cellAt(raw: Array<string | null>, index: number | undefined): string | null {
  if (index === undefined || index < 0) {
    return null;
  }
  return raw[index] ?? null;
}

export function validatePartnerSheet(sheet: ParsedSheet): {
  rows: PartnerImportRow[];
  errors: ImportRowError[];
} {
  const errors: ImportRowError[] = [];
  const header = sheet.rows[0] ?? [];
  const indexes = PARTNER_IMPORT_HEADERS.map((name) => headerIndex(header, name));
  if (indexes.some((index) => index < 0)) {
    return {
      rows: [],
      errors: [
        {
          row: 1,
          code: "headers",
          message:
            "La plantilla debe traer RFC, Nombre, Tipo de persona, Tipo, Calle, Número exterior, Número interior, Colonia, Municipio, Estado, País, CP, Email, Teléfono y WhatsApp.",
        },
      ],
    };
  }

  const [
    rfcIdx,
    nameIdx,
    typeIdx,
    originIdx,
    streetIdx,
    exteriorIdx,
    interiorIdx,
    neighborhoodIdx,
    municipalityIdx,
    stateIdx,
    countryIdx,
    postalIdx,
    emailIdx,
    phoneIdx,
    whatsappIdx,
  ] = indexes;

  const rows: PartnerImportRow[] = [];
  const seen = new Map<string, number>();
  sheet.rows.slice(1).forEach((raw, index) => {
    const rowNumber = index + 2;
    if (isRowEmpty(raw)) {
      return;
    }
    const displayName = (cellAt(raw, nameIdx) ?? "").trim();
    const personType = parsePersonType(cellAt(raw, typeIdx));
    const origin = parseOrigin(cellAt(raw, originIdx));
    const rfcRaw = cellAt(raw, rfcIdx);
    if (!displayName) {
      errors.push({
        row: rowNumber,
        column: "Nombre",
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
    if (!origin) {
      errors.push({
        row: rowNumber,
        column: "Tipo",
        code: "invalid_type",
        message: "El tipo debe ser Nacional o Extranjero.",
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
    if (rfc === GENERIC_RFC_NACIONAL && origin && origin !== "nacional") {
      errors.push({
        row: rowNumber,
        column: "Tipo",
        code: "invalid_type",
        message: "El RFC genérico nacional exige tipo Nacional.",
      });
    }
    if (rfc === GENERIC_RFC_EXTRANJERO && origin && origin !== "extranjero") {
      errors.push({
        row: rowNumber,
        column: "Tipo",
        code: "invalid_type",
        message: "El RFC genérico extranjero exige tipo Extranjero.",
      });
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
    if (displayName && personType && origin) {
      const parsed = partnerRowSchema.safeParse({ displayName, personType, origin, rfc });
      if (!parsed.success) {
        errors.push({
          row: rowNumber,
          code: "invalid_row",
          message: "La fila no cumple el esquema de la plantilla.",
        });
      } else {
        rows.push({
          row: rowNumber,
          displayName,
          personType,
          origin,
          rfc,
          street: optionalCell(cellAt(raw, streetIdx)),
          exteriorNumber: optionalCell(cellAt(raw, exteriorIdx)),
          interiorNumber: optionalCell(cellAt(raw, interiorIdx)),
          neighborhood: optionalCell(cellAt(raw, neighborhoodIdx)),
          municipality: optionalCell(cellAt(raw, municipalityIdx)),
          state: optionalCell(cellAt(raw, stateIdx)),
          country: optionalCell(cellAt(raw, countryIdx)),
          postalCode: optionalCell(cellAt(raw, postalIdx)),
          email: optionalCell(cellAt(raw, emailIdx)),
          phone: optionalCell(cellAt(raw, phoneIdx)),
          whatsapp: optionalCell(cellAt(raw, whatsappIdx)),
        });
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
        id, tenant_id, display_name, person_type, origin, rfc, rfc_source, rfc_origin, status,
        street, exterior_number, interior_number, neighborhood, municipality, state, country,
        postal_code, email, phone, whatsapp,
        created_by, created_at, updated_by, updated_at
      ) values (
        ${id}::uuid,
        ${context.tenantId}::uuid,
        ${row.displayName},
        ${row.personType},
        ${row.origin},
        ${row.rfc},
        ${rfcSource},
        ${rfcOrigin},
        'confirmado',
        ${row.street},
        ${row.exteriorNumber},
        ${row.interiorNumber},
        ${row.neighborhood},
        ${row.municipality},
        ${row.state},
        ${row.country},
        ${row.postalCode},
        ${row.email},
        ${row.phone},
        ${row.whatsapp},
        ${context.userId}::uuid,
        now(),
        ${context.userId}::uuid,
        now()
      )
    `);
  }
  return rows.length;
}
