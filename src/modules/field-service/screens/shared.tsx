"use client";

import { Button, Group, Select, Text, TextInput } from "@mantine/core";
import { useState } from "react";
import { RecordDialog } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";
import type { LineRecord } from "../services/lines";
import { formatDecimal, itemText, type ItemOption } from "./client";

export type FormLine = { key: string; itemId: string | null; quantity: string };

export function formLinesOf(lines: LineRecord[]): FormLine[] {
  return lines.map((line) => ({ key: line.id, itemId: line.itemId, quantity: line.quantity }));
}

export function linesBody(lines: FormLine[]) {
  return lines.map((line) => ({ itemId: line.itemId, quantity: line.quantity.trim() }));
}

/** Partidas opcionales de una orden o de un reporte: producto o servicio, y cantidad. */
export function LinesEditor({
  title,
  items,
  lines,
  onChange,
}: {
  title: string;
  items: ItemOption[];
  lines: FormLine[];
  onChange: (lines: FormLine[]) => void;
}) {
  const change = (key: string, values: Partial<FormLine>) =>
    onChange(lines.map((line) => (line.key === key ? { ...line, ...values } : line)));
  return (
    <>
      <Text fw={600}>{title}</Text>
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
            onClick={() => onChange(lines.filter((item) => item.key !== line.key))}
          >
            Quitar
          </Button>
        </Group>
      ))}
      <Group>
        <Button
          variant="default"
          onClick={() =>
            onChange([...lines, { key: crypto.randomUUID(), itemId: null, quantity: "" }])
          }
        >
          Agregar partida
        </Button>
      </Group>
    </>
  );
}

export function LinesTable({ title, lines }: { title: string; lines: LineRecord[] }) {
  return (
    <>
      <Text fw={600}>{title}</Text>
      <StandardTable
        rows={lines}
        rowKey={(line) => line.id}
        emptyLabel="Sin partidas."
        columns={[
          { key: "item", header: "Artículo", render: (line) => itemText(line.sku, line.itemName) },
          { key: "quantity", header: "Cantidad", render: (line) => formatDecimal(line.quantity) },
          { key: "unit", header: "Unidad", render: (line) => line.unitCode ?? "—" },
        ]}
      />
    </>
  );
}

/** Anular exige motivo. Se monta solo mientras está abierto, así empieza vacío. */
export function VoidDialog({
  title,
  note,
  pending,
  onClose,
  onConfirm,
}: {
  title: string;
  note: string;
  pending: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <RecordDialog
      opened
      onClose={onClose}
      title={title}
      actions={
        <>
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={pending} disabled={!reason.trim()} onClick={() => onConfirm(reason)}>
            Anular
          </Button>
        </>
      }
    >
      <Text size="sm">{note}</Text>
      <TextInput
        label="Motivo"
        value={reason}
        onChange={(event) => setReason(event.currentTarget.value)}
        required
      />
    </RecordDialog>
  );
}

export function MoreButton({ pending, onClick }: { pending?: boolean; onClick: () => void }) {
  return (
    <Group justify="center">
      <Button variant="default" loading={pending} onClick={onClick}>
        Ver más
      </Button>
    </Group>
  );
}
