"use client";

import { Button, Select, Text, Textarea, TextInput } from "@mantine/core";
import { useState } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import type { OrderRecord } from "../services/orders";
import type { ReportRecord } from "../services/reports";
import { labelOf, productText, sendJson } from "./client";
import { formLinesOf, LinesEditor, linesBody, useProducts, type FormLine } from "./shared";

/** Alta o edición de un borrador de reporte. Guardarlo no lo confirma. */
export function ReportDialog({
  tenantId,
  order,
  report,
  onClose,
  onSaved,
}: {
  tenantId: string;
  order: OrderRecord;
  /** Borrador por editar; sin él, se crea uno. */
  report: ReportRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { session } = useShell();
  const [reportType, setReportType] = useState<string | null>(report?.reportType ?? null);
  const [produced, setProduced] = useState(report?.producedQuantity ?? "");
  const [notes, setNotes] = useState(report?.notes ?? "");
  const [lines, setLines] = useState<FormLine[]>(() => formLinesOf(report?.lines ?? []));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const products = useProducts(tenantId, true, setError);
  const missingPlanned = order.lines.filter(
    (planned) => !lines.some((line) => line.productId === planned.productId),
  );

  async function save() {
    if (lines.some((line) => !line.productId)) {
      setError("Elige el producto de cada insumo.");
      return;
    }
    setPending(true);
    setError(null);
    const base = `/api/t/${tenantId}/manufacturing`;
    const response = await sendJson<ReportRecord>(
      session,
      report ? "PATCH" : "POST",
      report ? `${base}/reports/${report.id}` : `${base}/orders/${order.id}/reports`,
      {
        reportType,
        producedQuantity: produced.trim() || null,
        notes: notes || null,
        lines: linesBody(lines),
      },
    );
    setPending(false);
    if (response.ok) {
      onSaved();
    } else {
      setError(response.message);
    }
  }

  return (
    <RecordDialog
      opened
      onClose={onClose}
      title={report ? "Editar reporte de producción" : "Nuevo reporte de producción"}
      actions={
        <>
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={pending} onClick={() => void save()}>
            Guardar borrador
          </Button>
        </>
      }
    >
      {error ? <ErrorAlert message={error} /> : null}
      <Text>Producto: {productText(order.sku, order.productName)}</Text>
      <Select
        label="Tipo de reporte"
        description="Obligatorio para confirmar. Final: la orden ya no tendrá más producción."
        data={["parcial", "final"].map((value) => ({ value, label: labelOf(value) }))}
        value={reportType}
        onChange={setReportType}
        clearable
      />
      <TextInput
        label={`Cantidad producida${order.unitCode ? ` (${order.unitCode})` : ""}`}
        description="Obligatoria para confirmar. Solo producto bueno. Un parcial admite cero si trae insumos; un final lo admite siempre."
        inputMode="decimal"
        value={produced}
        onChange={(event) => setProduced(event.currentTarget.value)}
      />
      <Text fw={600}>Insumos usados</Text>
      <Text size="sm">Incluye en la cantidad el insumo desperdiciado.</Text>
      <LinesEditor
        lines={lines}
        products={products}
        onChange={setLines}
        extraAction={
          missingPlanned.length > 0 ? (
            <Button
              variant="default"
              onClick={() =>
                setLines((current) => [
                  ...current,
                  ...formLinesOf(missingPlanned).map((line) => ({ ...line, quantity: "" })),
                ])
              }
            >
              Agregar insumos previstos
            </Button>
          ) : null
        }
      />
      <Textarea
        label="Notas"
        value={notes}
        onChange={(event) => setNotes(event.currentTarget.value)}
        autosize
        minRows={2}
      />
      <Text size="sm">
        Este reporte no mueve existencia. Insumos y producto terminado se mueven con movimientos
        manuales en Almacén, con origen Fabricaciones y el folio {order.folio}.
      </Text>
    </RecordDialog>
  );
}
