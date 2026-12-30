import { buildXlsx } from "./xlsx-write.ts";
import type { ImportModuleKey } from "./types.ts";

export function officialTemplate(moduleKey: ImportModuleKey): { fileName: string; bytes: Buffer } {
  if (moduleKey === "partners") {
    return {
      fileName: "plantilla-terceros.xlsx",
      bytes: buildXlsx({
        sheetName: "Datos",
        rows: [["Nombre o razón social", "Tipo de persona", "RFC"]],
        extraSheets: [
          {
            name: "Instrucciones",
            rows: [
              ["Usa esta plantilla. El RFC es obligatorio. El RFC genérico no se asigna en el archivo."],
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
      rows: [["SKU", "Nombre", "Tipo", "Código de unidad", "Lote"]],
      extraSheets: [
        {
          name: "Instrucciones",
          rows: [
            ["Usa esta plantilla. La unidad debe existir y estar activa. Un servicio solo acepta lote No."],
          ],
        },
      ],
    }),
  };
}
