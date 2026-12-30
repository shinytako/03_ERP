import { buildXlsx } from "./xlsx-write.ts";
import type { ImportModuleKey } from "./types.ts";

export function officialTemplate(moduleKey: ImportModuleKey): { fileName: string; bytes: Buffer } {
  if (moduleKey === "partners") {
    return {
      fileName: "plantilla-terceros.xlsx",
      bytes: buildXlsx({
        sheetName: "Datos",
        rows: [
          [
            "RFC",
            "Nombre",
            "Tipo de persona",
            "Tipo",
            "Calle",
            "Número exterior",
            "Número interior",
            "Colonia",
            "Municipio",
            "Estado",
            "País",
            "CP",
            "Email",
            "Teléfono",
            "WhatsApp",
          ],
        ],
        extraSheets: [
          {
            name: "Instrucciones",
            rows: [
              [
                "Usa esta plantilla. RFC, Nombre, Tipo de persona y Tipo son obligatorios. Tipo es Nacional o Extranjero. El RFC genérico no se asigna en el archivo. El resto de columnas es opcional.",
              ],
            ],
          },
        ],
      }),
    };
  }
  return {
    fileName: "plantilla-catalogo.xlsx",
    bytes: buildXlsx({
      sheetName: "Datos",
      rows: [["SKU", "Nombre", "Tipo", "Código de unidad", "Lote", "Código de clasificación"]],
      extraSheets: [
        {
          name: "Instrucciones",
          rows: [
            [
              "Usa esta plantilla. La unidad y la clasificación deben existir y estar activas. Un servicio solo acepta lote No.",
            ],
          ],
        },
      ],
    }),
  };
}
