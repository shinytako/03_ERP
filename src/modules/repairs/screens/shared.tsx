"use client";

import { Button, Group, Text, TextInput } from "@mantine/core";
import { useState } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { RecordDialog } from "@/core/shell/standard-record";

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
