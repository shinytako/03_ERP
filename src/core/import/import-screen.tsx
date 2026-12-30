"use client";

import { Button, FileInput, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { StandardTable } from "@/core/shell/standard-table";
import type { ImportModuleKey, ImportReport } from "./types";

export function ImportScreen({
  tenantId,
  moduleKey,
  title,
  permission,
}: {
  tenantId: string;
  moduleKey: ImportModuleKey;
  title: string;
  permission: string;
}) {
  const { session } = useShell();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());

  async function downloadTemplate() {
    setError(null);
    const response = await fetch(
      `/api/t/${tenantId}/imports/templates?moduleKey=${moduleKey}`,
    );
    if (!response.ok) {
      const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
      setError(trackingMessage(payload, "No se pudo descargar la plantilla."));
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = moduleKey === "partners" ? "plantilla-terceros.xlsx" : "plantilla-catalogo.xlsx";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function submit() {
    if (!file) {
      setError("Elige un archivo .xlsx.");
      return;
    }
    setPending(true);
    setError(null);
    setReport(null);
    setSuccess(null);
    const body = new FormData();
    body.set("moduleKey", moduleKey);
    body.set("clientOperationId", operationId);
    body.set("file", file);
    const response = await fetch(`/api/t/${tenantId}/imports`, {
      method: "POST",
      headers: { "X-CSRF-Token": session.csrfToken },
      body,
    });
    const payload = (await response.json()) as {
      rowCount?: number;
      importId?: string;
      report?: ImportReport;
      error?: { message?: string; request_id?: string };
    };
    setPending(false);
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo importar el archivo."));
      setReport(payload.report ?? null);
      return;
    }
    setSuccess(`Se importaron ${payload.rowCount ?? 0} filas confirmadas.`);
    setOperationId(crypto.randomUUID());
  }

  return (
    <ScreenFrame
      permission={permission}
      title={title}
      error={error}
      actions={
        <Button variant="default" onClick={() => void downloadTemplate()}>
          Descargar plantilla
        </Button>
      }
    >
      <Stack>
        <FileInput
          label="Archivo .xlsx"
          placeholder="Elige el archivo"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          value={file}
          onChange={setFile}
        />
        <Button loading={pending} onClick={() => void submit()}>
          Importar
        </Button>
        {success ? <Text>{success}</Text> : null}
        {report ? (
          <StandardTable
            rows={report.errors}
            rowKey={(item) => `${item.row}-${item.column ?? ""}-${item.code}-${item.message}`}
            emptyLabel="No hay errores."
            columns={[
              { key: "row", header: "Fila", render: (item) => String(item.row) },
              { key: "column", header: "Columna", render: (item) => item.column ?? "—" },
              { key: "message", header: "Error", render: (item) => item.message },
            ]}
          />
        ) : null}
      </Stack>
    </ScreenFrame>
  );
}
