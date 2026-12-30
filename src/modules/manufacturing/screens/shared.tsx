"use client";

import { Button, Group, Select, Text, TextInput } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { RecordDialog } from "@/core/shell/standard-record";
import type { LineRecord } from "../services/lines";
import { productText, requestProducts, type ProductOption } from "./client";

export type FormLine = {
  key: string;
  productId: string | null;
  quantity: string;
  /** Nombre conocido, por si Catálogo no devuelve el producto. */
  label?: string;
};

export function formLinesOf(lines: LineRecord[]): FormLine[] {
  return lines.map((line) => ({
    key: line.id,
    productId: line.productId,
    quantity: line.quantity,
    label: productText(line.sku, line.productName),
  }));
}

export function linesBody(lines: FormLine[]) {
  return lines.map((line) => ({ productId: line.productId, quantity: line.quantity.trim() }));
}

/** Carga los productos del selector mientras `enabled` sea verdadero. */
export function useProducts(
  tenantId: string,
  enabled: boolean,
  onError: (message: string) => void,
): ProductOption[] {
  const [products, setProducts] = useState<ProductOption[]>([]);
  useEffect(() => {
    if (!enabled) {
      return;
    }
    void (async () => {
      const result = await requestProducts(tenantId);
      if (result.ok) {
        setProducts(result.data);
      } else {
        onError(result.message);
      }
    })();
  }, [enabled, onError, tenantId]);
  return products;
}

export function productChoices(
  products: ProductOption[],
  current: string | null,
  currentLabel?: string,
): Array<{ value: string; label: string }> {
  const choices = products.map((item) => ({
    value: item.id,
    label: `${productText(item.sku, item.name)} (${item.unitCode})`,
  }));
  if (current && !products.some((item) => item.id === current)) {
    choices.push({ value: current, label: currentLabel ?? productText(null, null) });
  }
  return choices;
}

/** Captura de insumos previstos o usados. El servidor valida repetidos y cantidades. */
export function LinesEditor({
  lines,
  products,
  onChange,
  extraAction,
}: {
  lines: FormLine[];
  products: ProductOption[];
  onChange: (update: (current: FormLine[]) => FormLine[]) => void;
  extraAction?: ReactNode;
}) {
  const change = (key: string, values: Partial<FormLine>) =>
    onChange((current) =>
      current.map((line) => (line.key === key ? { ...line, ...values } : line)),
    );
  return (
    <>
      {lines.map((line) => (
        <Group key={line.key} align="flex-end">
          <Select
            label="Insumo"
            data={productChoices(products, line.productId, line.label)}
            value={line.productId}
            onChange={(value) => change(line.key, { productId: value })}
            nothingFoundMessage="No hay productos confirmados."
            searchable
            required
          />
          <TextInput
            label="Cantidad del insumo"
            inputMode="decimal"
            value={line.quantity}
            onChange={(event) => change(line.key, { quantity: event.currentTarget.value })}
            required
          />
          <Button
            variant="default"
            onClick={() => onChange((current) => current.filter((item) => item.key !== line.key))}
          >
            Quitar
          </Button>
        </Group>
      ))}
      <Group>
        <Button
          variant="default"
          onClick={() =>
            onChange((current) => [
              ...current,
              { key: crypto.randomUUID(), productId: null, quantity: "" },
            ])
          }
        >
          Agregar insumo
        </Button>
        {extraAction}
      </Group>
    </>
  );
}

/** Anular exige motivo. Se monta solo mientras está abierto, así empieza vacío. */
export function VoidDialog({
  title,
  note,
  error,
  pending,
  onClose,
  onConfirm,
}: {
  title: string;
  note: string;
  error: string | null;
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
      {error ? <ErrorAlert message={error} /> : null}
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
