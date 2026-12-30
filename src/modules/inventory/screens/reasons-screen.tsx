"use client";

import { Button, Text, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";
import { requestJson, type ReasonOption } from "./client";
import { InventoryFrame } from "./inventory-frame";

export function ReasonsScreen({ tenantId }: { tenantId: string }) {
  const { session } = useShell();
  const [items, setItems] = useState<ReasonOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<ReasonOption | null>(null);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);

  const canManage = session.permissions.includes("inventory.reasons.manage");
  const base = `/api/t/${tenantId}/inventory/reasons`;

  const load = useCallback(async () => {
    const result = await requestJson<{ items: ReasonOption[] }>(
      `/api/t/${tenantId}/inventory/reasons`,
      "No se pudieron leer las razones.",
    );
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    setItems(result.data.items);
  }, [tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  function openRecord(item: ReasonOption | null) {
    setEditing(item);
    setName(item?.name ?? "");
    setOpened(true);
  }

  async function send(body: Record<string, string>) {
    setPending(true);
    setError(null);
    const result = await requestJson(
      editing ? `${base}/${editing.id}` : base,
      "No se pudo guardar la razón.",
      {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrfToken },
        body: JSON.stringify(body),
      },
    );
    setPending(false);
    setOpened(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await load();
  }

  return (
    <InventoryFrame
      permission="inventory.reasons.read"
      title="Razones de movimiento"
      error={error}
      actions={canManage ? <Button onClick={() => openRecord(null)}>Nueva razón</Button> : null}
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay razones."
        columns={[
          { key: "code", header: "Código", render: (item) => item.code },
          { key: "name", header: "Nombre", render: (item) => item.name },
          { key: "seed", header: "Semilla", render: (item) => (item.isSeed ? "Sí" : "No") },
          {
            key: "linked",
            header: "Módulo vinculado",
            render: (item) => item.linkedModuleKey ?? "—",
          },
          { key: "status", header: "Estado", render: (item) => item.status },
          {
            key: "open",
            header: "Ficha",
            render: (item) => (
              <Button variant="subtle" onClick={() => openRecord(item)}>
                Abrir
              </Button>
            ),
          },
        ]}
      />
      <RecordDialog
        opened={opened}
        onClose={() => setOpened(false)}
        title={editing ? `Razón ${editing.code}` : "Nueva razón"}
        actions={
          <>
            <Button variant="default" onClick={() => setOpened(false)}>
              {canManage ? "Cancelar" : "Cerrar"}
            </Button>
            {canManage && editing && !editing.isSeed && editing.status === "activa" ? (
              <Button
                variant="default"
                loading={pending}
                onClick={() => void send({ status: "inactiva" })}
              >
                Inactivar
              </Button>
            ) : null}
            {canManage ? (
              <Button loading={pending} onClick={() => void send({ name })}>
                Guardar
              </Button>
            ) : null}
          </>
        }
      >
        <TextInput
          label="Nombre"
          value={name}
          disabled={!canManage}
          onChange={(event) => setName(event.currentTarget.value)}
          required
        />
        {editing ? (
          <>
            <TextInput label="Módulo vinculado" value={editing.linkedModuleKey ?? "—"} disabled />
            <Text size="sm">
              {editing.isSeed ? "Razón semilla: no se inactiva." : `Estado: ${editing.status}`}
            </Text>
          </>
        ) : (
          <Text size="sm">El sistema asigna el siguiente código.</Text>
        )}
      </RecordDialog>
    </InventoryFrame>
  );
}
