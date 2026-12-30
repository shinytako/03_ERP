"use client";

import { Button, NumberInput, Select, Text, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { formatInteger } from "@/core/shell/format";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";

type SeriesItem = {
  id: string;
  branchId: string;
  documentType: string;
  prefix: string;
  padLength: number;
  nextNumber: string;
  status: string;
};

export function FolioSeriesScreen({ tenantId }: { tenantId: string }) {
  const { session } = useShell();
  const [items, setItems] = useState<SeriesItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<SeriesItem | null>(null);
  const [documentType, setDocumentType] = useState("");
  const [prefix, setPrefix] = useState("");
  const [padLength, setPadLength] = useState<number | string>(6);
  const [status, setStatus] = useState("activa");
  const [pending, setPending] = useState(false);

  const loadSeries = useCallback(async () => {
    if (!session.branchId) {
      setError("Falta la sucursal.");
      return;
    }
    const response = await fetch(`/api/t/${tenantId}/folio-series`, {
      headers: { "X-Branch-Id": session.branchId },
    });
    const payload = (await response.json()) as {
      items?: SeriesItem[];
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudieron leer las series."));
      return;
    }
    setError(null);
    setItems(payload.items ?? []);
  }, [session.branchId, tenantId]);

  useEffect(() => {
    void (async () => {
      await loadSeries();
    })();
  }, [loadSeries]);

  function openCreate() {
    setEditing(null);
    setDocumentType("");
    setPrefix("");
    setPadLength(6);
    setStatus("activa");
    setOpened(true);
  }

  function openEdit(item: SeriesItem) {
    setEditing(item);
    setDocumentType(item.documentType);
    setPrefix(item.prefix);
    setPadLength(item.padLength);
    setStatus(item.status);
    setOpened(true);
  }

  async function save() {
    if (!session.branchId) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const headers = {
        "Content-Type": "application/json",
        "X-CSRF-Token": session.csrfToken,
        "X-Branch-Id": session.branchId,
      };
      const response = editing
        ? await fetch(`/api/t/${tenantId}/folio-series/${editing.id}`, {
            method: "PATCH",
            headers,
            body: JSON.stringify({
              prefix,
              padLength: Number(padLength),
              status,
            }),
          })
        : await fetch(`/api/t/${tenantId}/folio-series`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              branchId: session.branchId,
              documentType,
              prefix,
              padLength: Number(padLength),
            }),
          });
      const payload = (await response.json()) as {
        error?: { message?: string; request_id?: string };
      };
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo guardar la serie."));
        return;
      }
      setOpened(false);
      await loadSeries();
    } catch {
      setError("No se pudo guardar la serie.");
    } finally {
      setPending(false);
    }
  }

  const branchName = (branchId: string) => {
    const branch = session.branches.find((item) => item.id === branchId);
    return branch ? `${branch.code} · ${branch.name}` : branchId;
  };

  return (
    <ScreenFrame
      permission="core.folios.manage"
      title="Series de folios"
      error={error}
      actions={<Button onClick={openCreate}>Nueva serie</Button>}
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay series de folios."
        columns={[
          { key: "branch", header: "Sucursal", render: (item) => branchName(item.branchId) },
          { key: "documentType", header: "Tipo de documento", render: (item) => item.documentType },
          { key: "prefix", header: "Prefijo", render: (item) => item.prefix },
          { key: "padLength", header: "Longitud", render: (item) => formatInteger(item.padLength) },
          { key: "nextNumber", header: "Siguiente número", render: (item) => formatInteger(item.nextNumber) },
          { key: "status", header: "Estado", render: (item) => item.status },
          {
            key: "actions",
            header: "Acciones",
            render: (item) => (
              <Button variant="default" onClick={() => openEdit(item)}>
                Editar
              </Button>
            ),
          },
        ]}
      />
      <RecordDialog
        opened={opened}
        onClose={() => setOpened(false)}
        title={editing ? "Editar serie de folios" : "Nueva serie de folios"}
        actions={
          <>
            <Button variant="default" onClick={() => setOpened(false)}>
              Cancelar
            </Button>
            <Button loading={pending} onClick={() => void save()}>
              Guardar
            </Button>
          </>
        }
      >
        <TextInput
          label="Tipo de documento"
          value={documentType}
          onChange={(event) => setDocumentType(event.currentTarget.value)}
          disabled={Boolean(editing)}
          required
        />
        <TextInput
          label="Prefijo"
          value={prefix}
          onChange={(event) => setPrefix(event.currentTarget.value)}
          required
        />
        <NumberInput
          label="Longitud del consecutivo"
          value={padLength}
          onChange={setPadLength}
          min={1}
          max={12}
          allowDecimal={false}
          allowNegative={false}
          required
        />
        {editing ? (
          <Select
            label="Estado"
            data={[
              { value: "activa", label: "Activa" },
              { value: "inactiva", label: "Inactiva" },
            ]}
            value={status}
            onChange={(value) => setStatus(value ?? "activa")}
            allowDeselect={false}
          />
        ) : null}
        <Text size="sm">El siguiente número no se rebobina al editar.</Text>
      </RecordDialog>
    </ScreenFrame>
  );
}
