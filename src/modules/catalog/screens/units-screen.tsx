"use client";

import { Button, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog, StandardRecord } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";

type UnitItem = {
  id: string;
  code: string;
  name: string;
  status: string;
};

export function UnitsScreen({ tenantId }: { tenantId: string }) {
  const { session } = useShell();
  const [items, setItems] = useState<UnitItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editName, setEditName] = useState("");
  const [editStatus, setEditStatus] = useState("activa");
  const [pending, setPending] = useState(false);

  const mutationHeaders = {
    "Content-Type": "application/json",
    "X-CSRF-Token": session.csrfToken,
  };

  const load = useCallback(async () => {
    const response = await fetch(`/api/t/${tenantId}/catalog/units`);
    const payload = (await response.json()) as {
      items?: UnitItem[];
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudieron leer las unidades."));
      return;
    }
    setError(null);
    setItems(payload.items ?? []);
  }, [tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function saveUnit() {
    setPending(true);
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/catalog/units`, {
      method: "POST",
      headers: mutationHeaders,
      body: JSON.stringify({ code, name }),
    });
    const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
    setPending(false);
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo guardar la unidad."));
      return;
    }
    setOpened(false);
    setCode("");
    setName("");
    await load();
  }

  async function saveEdit() {
    if (!editId) {
      return;
    }
    setPending(true);
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/catalog/units/${editId}`, {
      method: "PATCH",
      headers: mutationHeaders,
      body: JSON.stringify({ name: editName, status: editStatus }),
    });
    const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
    setPending(false);
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo actualizar la unidad."));
      return;
    }
    setEditOpen(false);
    await load();
  }

  const canManage = session.permissions.includes("catalog.units.manage");
  const moduleActive = session.modules.some(
    (module) => module.moduleKey === "catalog" && module.status === "activo",
  );

  if (!moduleActive) {
    return (
      <ScreenFrame permission="catalog.items.read" title="Unidades de medida" error="Ese módulo no está activo.">
        {null}
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame
      permission="catalog.items.read"
      title="Unidades de medida"
      error={error}
      actions={canManage ? <Button onClick={() => setOpened(true)}>Nueva unidad</Button> : null}
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay unidades."
        columns={[
          { key: "code", header: "Código", render: (item) => item.code },
          { key: "name", header: "Nombre", render: (item) => item.name },
          { key: "status", header: "Estado", render: (item) => item.status },
          {
            key: "edit",
            header: "Ficha",
            render: (item) =>
              canManage ? (
                <Button
                  variant="subtle"
                  onClick={() => {
                    setEditId(item.id);
                    setEditCode(item.code);
                    setEditName(item.name);
                    setEditStatus(item.status);
                    setEditOpen(true);
                  }}
                >
                  Abrir
                </Button>
              ) : (
                item.status
              ),
          },
        ]}
      />
      <RecordDialog
        opened={opened}
        onClose={() => setOpened(false)}
        title="Nueva unidad"
        actions={
          <>
            <Button variant="default" onClick={() => setOpened(false)}>
              Cancelar
            </Button>
            <Button loading={pending} onClick={() => void saveUnit()}>
              Guardar
            </Button>
          </>
        }
      >
        <TextInput label="Código" value={code} onChange={(event) => setCode(event.currentTarget.value)} />
        <TextInput label="Nombre" value={name} onChange={(event) => setName(event.currentTarget.value)} />
      </RecordDialog>
      <RecordDialog
        opened={editOpen}
        onClose={() => setEditOpen(false)}
        title="Unidad de medida"
        actions={
          <>
            <Button variant="default" onClick={() => setEditOpen(false)}>
              Cancelar
            </Button>
            <Button loading={pending} onClick={() => void saveEdit()}>
              Guardar
            </Button>
            <Button
              variant="default"
              loading={pending}
              onClick={() => {
                setEditStatus(editStatus === "activa" ? "inactiva" : "activa");
              }}
            >
              {editStatus === "activa" ? "Marcar inactiva" : "Marcar activa"}
            </Button>
          </>
        }
      >
        <StandardRecord framed={false}>
          <TextInput label="Código" value={editCode} disabled />
          <TextInput
            label="Nombre"
            value={editName}
            onChange={(event) => setEditName(event.currentTarget.value)}
          />
        </StandardRecord>
      </RecordDialog>
    </ScreenFrame>
  );
}
