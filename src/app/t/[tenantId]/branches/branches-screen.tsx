"use client";

import { Button, Group, MultiSelect, Select, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";

type BranchItem = { id: string; code: string; name: string; status: string };
type BranchDetail = BranchItem & { userIds: string[] };
type UserItem = { id: string; login: string; displayName: string };

export function BranchesScreen({ tenantId }: { tenantId: string }) {
  const { session } = useShell();
  const [items, setItems] = useState<BranchItem[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [assigning, setAssigning] = useState<BranchDetail | null>(null);
  const [editing, setEditing] = useState<BranchItem | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState("activa");
  const [userIds, setUserIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);

  const headers = useCallback(() => {
    if (!session.branchId) {
      throw new Error("Falta la sucursal.");
    }
    return {
      "Content-Type": "application/json",
      "X-CSRF-Token": session.csrfToken,
      "X-Branch-Id": session.branchId,
    };
  }, [session]);

  const load = useCallback(async () => {
    if (!session.branchId) {
      setError("Falta la sucursal.");
      return;
    }
    const response = await fetch(`/api/t/${tenantId}/branches`, {
      headers: { "X-Branch-Id": session.branchId },
    });
    const payload = (await response.json()) as {
      items?: BranchItem[];
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudieron leer las sucursales."));
      return;
    }
    setError(null);
    setItems(payload.items ?? []);
    if (session.permissions.includes("core.users.manage")) {
      const usersResponse = await fetch(`/api/t/${tenantId}/users`);
      const usersPayload = (await usersResponse.json()) as { items?: UserItem[] };
      if (usersResponse.ok) {
        setUsers(usersPayload.items ?? []);
      }
    }
  }, [session, tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setCode("");
    setName("");
    setStatus("activa");
    setOpened(true);
  }

  function openEdit(item: BranchItem) {
    setEditing(item);
    setCode(item.code);
    setName(item.name);
    setStatus(item.status);
    setOpened(true);
  }

  async function openAssign(item: BranchItem) {
    if (!session.branchId) {
      return;
    }
    const response = await fetch(`/api/t/${tenantId}/branches/${item.id}`, {
      headers: { "X-Branch-Id": session.branchId },
    });
    const payload = (await response.json()) as BranchDetail & {
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo leer la sucursal."));
      return;
    }
    setAssigning(payload);
    setUserIds(payload.userIds);
  }

  async function save() {
    setPending(true);
    setError(null);
    try {
      const response = editing
        ? await fetch(`/api/t/${tenantId}/branches/${editing.id}`, {
            method: "PATCH",
            headers: headers(),
            body: JSON.stringify({ name, status }),
          })
        : await fetch(`/api/t/${tenantId}/branches`, {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({ code, name }),
          });
      const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo guardar la sucursal."));
        return;
      }
      setOpened(false);
      await load();
    } catch {
      setError("No se pudo guardar la sucursal.");
    } finally {
      setPending(false);
    }
  }

  async function saveAssignment() {
    if (!assigning) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/t/${tenantId}/branches/${assigning.id}/users`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({ userIds }),
      });
      const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo asignar la sucursal."));
        return;
      }
      setAssigning(null);
      await load();
    } catch {
      setError("No se pudo asignar la sucursal.");
    } finally {
      setPending(false);
    }
  }

  return (
    <ScreenFrame
      permission="core.branches.manage"
      title="Sucursales"
      error={error}
      actions={<Button onClick={openCreate}>Nueva sucursal</Button>}
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay sucursales."
        columns={[
          { key: "code", header: "Código", render: (item) => item.code },
          { key: "name", header: "Nombre", render: (item) => item.name },
          { key: "status", header: "Estado", render: (item) => item.status },
          {
            key: "actions",
            header: "Acciones",
            render: (item) => (
              <Group>
                <Button variant="default" onClick={() => openEdit(item)}>
                  Editar
                </Button>
                <Button variant="default" onClick={() => void openAssign(item)}>
                  Asignar cuentas
                </Button>
              </Group>
            ),
          },
        ]}
      />
      <RecordDialog
        opened={opened}
        onClose={() => setOpened(false)}
        title={editing ? "Editar sucursal" : "Nueva sucursal"}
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
              { value: "activa", label: "Activa" },
              { value: "inactiva", label: "Inactiva" },
            ]}
            value={status}
            onChange={(value) => setStatus(value ?? "activa")}
            allowDeselect={false}
          />
        ) : null}
      </RecordDialog>
      <RecordDialog
        opened={Boolean(assigning)}
        onClose={() => setAssigning(null)}
        title="Asignar cuentas a la sucursal"
        actions={
          <>
            <Button variant="default" onClick={() => setAssigning(null)}>
              Cancelar
            </Button>
            <Button loading={pending} onClick={() => void saveAssignment()}>
              Guardar
            </Button>
          </>
        }
      >
        <MultiSelect
          label="Cuentas"
          data={users.map((user) => ({
            value: user.id,
            label: `${user.displayName} (${user.login})`,
          }))}
          value={userIds}
          onChange={setUserIds}
          searchable
        />
      </RecordDialog>
    </ScreenFrame>
  );
}
