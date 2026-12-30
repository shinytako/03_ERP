"use client";

import { Button, Text, TextInput } from "@mantine/core";
import { useState } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { RecordDialog } from "@/core/shell/standard-record";

/** La fecha de salida no se captura: la pone el servidor al registrar. */
export function DeliveryDialog({
  error,
  pending,
  onClose,
  onConfirm,
}: {
  error: string | null;
  pending: boolean;
  onClose: () => void;
  onConfirm: (delivery: { invoiceRef: string; deliveryMethod: string }) => void;
}) {
  const [invoiceRef, setInvoiceRef] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState("");
  return (
    <RecordDialog
      opened
      onClose={onClose}
      title="Registrar entrega"
      actions={
        <>
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={pending}
            disabled={!invoiceRef.trim() || !deliveryMethod.trim()}
            onClick={() => onConfirm({ invoiceRef, deliveryMethod })}
          >
            Registrar entrega
          </Button>
        </>
      }
    >
      {error ? <ErrorAlert message={error} /> : null}
      <Text size="sm">
        Regístrala cuando el equipo sale del taller: la fecha de salida es la de este momento.
      </Text>
      <TextInput
        label="Factura"
        description="Número de la factura emitida fuera del ERP."
        value={invoiceRef}
        onChange={(event) => setInvoiceRef(event.currentTarget.value)}
        required
      />
      <TextInput
        label="Medio de entrega"
        placeholder="Recoge el cliente, paquetería, chofer"
        value={deliveryMethod}
        onChange={(event) => setDeliveryMethod(event.currentTarget.value)}
        required
      />
    </RecordDialog>
  );
}
