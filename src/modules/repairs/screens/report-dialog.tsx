"use client";

import { Button, Group, Select, Text, Textarea, TextInput } from "@mantine/core";
import { useEffect, useState } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import type { ReportRecord } from "../services/reports";
import { labelOf, requestAll, sendJson, type ItemOption } from "./client";

type FormLine = { key: string; itemId: string | null; quantity: string };

/** Alta o edición de un borrador de reporte. Guardarlo no lo confirma. */
export function ReportDialog({
  tenantId,
  orderId,
  report,
  onClose,
  onSaved,
}: {
  tenantId: string;
  orderId: string;
  /** Borrador por editar; sin él, se crea uno. */
  report: ReportRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { session } = useShell();
  const [items, setItems] = useState<ItemOption[]>([]);
  const [workDone, setWorkDone] = useState(report?.workDone ?? "");
  const [result, setResult] = useState<string | null>(report?.result ?? null);
  const [lines, setLines] = useState<FormLine[]>(() =>
    (report?.lines ?? []).map((line) => ({
      key: line.id,
      itemId: line.itemId,
      quantity: line.quantity,
    })),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void (async () => {
      const response = await requestAll<ItemOption>(
        `/api/t/${tenantId}/catalog`,
        "No se pudo leer el catálogo.",
      );
      if (response.ok) {
        setItems(response.data.filter((item) => item.status === "confirmado"));
      } else {
        setError(response.message);
      }
    })();
  }, [tenantId]);

  const change = (key: string, values: Partial<FormLine>) =>
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...values } : line)),
    );

  async function save() {
    if (lines.some((line) => !line.itemId)) {
      setError("Elige el artículo de cada partida.");
      return;
    }
    setPending(true);
    setError(null);
    const base = `/api/t/${tenantId}/repairs`;
    const response = await sendJson<ReportRecord>(
      session,
      report ? "PATCH" : "POST",
      report ? `${base}/reports/${report.id}` : `${base}/orders/${orderId}/reports`,
      {
        workDone: workDone || null,
        result,
        lines: lines.map((line) => ({ itemId: line.itemId, quantity: line.quantity.trim() })),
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
      title={report ? "Editar reporte de taller" : "Nuevo reporte de taller"}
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
      <Textarea
        label="Trabajo realizado"
        description="Obligatorio para confirmar. Si el equipo no tuvo arreglo, explícalo aquí."
        value={workDone}
        onChange={(event) => setWorkDone(event.currentTarget.value)}
        autosize
        minRows={3}
      />
      <Select
        label="Resultado"
        description="Obligatorio para confirmar. Terminado: el taller ya no hará más trabajo."
        data={["pendiente", "terminado"].map((value) => ({ value, label: labelOf(value) }))}
        value={result}
        onChange={setResult}
        clearable
      />
      <Text fw={600}>Refacciones y servicios usados</Text>
      {lines.map((line) => (
        <Group key={line.key} align="flex-end">
          <Select
            label="Artículo"
            data={items.map((item) => ({ value: item.id, label: `${item.sku} · ${item.name}` }))}
            value={line.itemId}
            onChange={(value) => change(line.key, { itemId: value })}
            searchable
            required
          />
          <TextInput
            label="Cantidad"
            inputMode="decimal"
            value={line.quantity}
            onChange={(event) => change(line.key, { quantity: event.currentTarget.value })}
            required
          />
          <Button
            variant="default"
            onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
          >
            Quitar
          </Button>
        </Group>
      ))}
      <Group>
        <Button
          variant="default"
          onClick={() =>
            setLines((current) => [
              ...current,
              { key: crypto.randomUUID(), itemId: null, quantity: "" },
            ])
          }
        >
          Agregar partida
        </Button>
      </Group>
      <Text size="sm">
        Este reporte no mueve existencia. Las refacciones salen con un movimiento manual en Almacén,
        con el folio de la orden.
      </Text>
    </RecordDialog>
  );
}
