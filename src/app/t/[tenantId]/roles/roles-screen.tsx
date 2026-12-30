"use client";

import { Button, MultiSelect, Select, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";

type RoleItem = { id: string; code: string; name: string; isSeed: boolean; status: string };
type RoleDetail = RoleItem & { permissionCodes: string[] };
type PermissionItem = { code: string; description: string };

export function RolesScreen({ tenantId }: { tenantId: string }) {
  const { session } = useShell();
  const [items, setItems] = useState<RoleItem[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<RoleDetail | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState("activo");
  const [permissionCodes, setPermissionCodes] = useState<string[]>([]);
  const [pending, setPending] = useState(false);

  const mutationHeaders = {
    "Content-Type": "application/json",
    "X-CSRF-Token": session.csrfToken,
  };

  const load = useCallback(async () => {
    const [rolesResponse, permissionsResponse] = await Promise.all([
      fetch(`/api/t/${tenantId}/roles`),
      fetch(`/api/t/${tenantId}/permissions`),
    ]);
    const rolesPayload = (await rolesResponse.json()) as {
      items?: RoleItem[];
      error?: { message?: string; request_id?: string };
    };
    const permissionsPayload = (await permissionsResponse.json()) as { items?: PermissionItem[] };
    if (!rolesResponse.ok) {
      setError(trackingMessage(rolesPayload, "No se pudieron leer los roles."));
      return;
    }
    setError(null);
    setItems(rolesPayload.items ?? []);
    setPermissions(permissionsPayload.items ?? []);
  }, [tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setCode("");
    setName("");
    setStatus("activo");
    setPermissionCodes(["core.session.use"]);
    setOpened(true);
  }

  async function openEdit(item: RoleItem) {
    const response = await fetch(`/api/t/${tenantId}/roles/${item.id}`);
    const payload = (await response.json()) as RoleDetail & {
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo leer el rol."));
      return;
    }
    setEditing(payload);
    setCode(payload.code);
    setName(payload.name);
    setStatus(payload.status);
    setPermissionCodes(payload.permissionCodes);
    setOpened(true);
  }

  async function save() {
    setPending(true);
    setError(null);
    try {
      const response = editing
        ? await fetch(`/api/t/${tenantId}/roles/${editing.id}`, {
            method: "PATCH",
            headers: mutationHeaders,
            body: JSON.stringify({ name, status, permissionCodes }),
          })
        : await fetch(`/api/t/${tenantId}/roles`, {
            method: "POST",
            headers: mutationHeaders,
            body: JSON.stringify({ code, name, permissionCodes }),
          });
      const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo guardar el rol."));
        return;
      }
      setOpened(false);
      await load();
    } catch {
      setError("No se pudo guardar el rol.");
    } finally {
      setPending(false);
    }
  }

  return (
    <ScreenFrame
      permission="core.roles.manage"
      title="Roles"
      error={error}
      actions={<Button onClick={openCreate}>Nuevo rol</Button>}
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay roles."
        columns={[
          { key: "code", header: "Código", render: (item) => item.code },
          { key: "name", header: "Nombre", render: (item) => item.name },
          { key: "status", header: "Estado", render: (item) => item.status },
          {
            key: "actions",
            header: "Acciones",
            render: (item) => (
              <Button variant="default" onClick={() => void openEdit(item)}>
                Editar
              </Button>
            ),
          },
        ]}
      />
      <RecordDialog
        opened={opened}
        onClose={() => setOpened(false)}
        title={editing ? "Editar rol" : "Nuevo rol"}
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
          label="Código"
          value={code}
          onChange={(event) => setCode(event.currentTarget.value)}
          disabled={Boolean(editing)}
          required
        />
        <TextInput
          label="Nombre"
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          required
        />
        {editing ? (
          <Select
            label="Estado"
            data={[
              { value: "activo", label: "Activo" },
              { value: "inactivo", label: "Inactivo" },
            ]}
            value={status}
            onChange={(value) => setStatus(value ?? "activo")}
            allowDeselect={false}
          />
        ) : null}
        <MultiSelect
          label="Permisos"
          data={permissions.map((permission) => ({
            value: permission.code,
            label: permission.description,
          }))}
          value={permissionCodes}
          onChange={setPermissionCodes}
          searchable
        />
      </RecordDialog>
    </ScreenFrame>
  );
}
