import { mkdirSync } from "node:fs";
import path from "node:path";
import writeXlsxFile from "write-excel-file/node";

const outDir = path.resolve("fixtures");
mkdirSync(outDir, { recursive: true });

const schema = [
  { column: "cantidad_texto", type: String, value: (row) => row.cantidadTexto },
  { column: "cantidad_numero", type: Number, value: (row) => row.cantidadNumero },
  { column: "fecha_formato", type: Date, format: "yyyy-mm-dd", value: (row) => row.fechaFormato },
  { column: "fecha_serial_general", type: Number, value: (row) => row.fechaSerialGeneral },
];

const rows = [
  {
    cantidadTexto: "10.50",
    cantidadNumero: 10.123456,
    fechaFormato: new Date(Date.UTC(2026, 11, 22)),
    fechaSerialGeneral: 46378,
  },
];

await writeXlsxFile(rows, {
  schema,
  filePath: path.join(outDir, "sample.xlsx"),
});

console.log("wrote fixtures/sample.xlsx");
