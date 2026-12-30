"use client";

import { Button, Group, MultiSelect, Text, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";

type UserItem = {
  id: string;
  login: string;
  displayName: string;
  status: string;
  mustChangePassword: boolean;
};
type UserDetail = UserItem & { roleIds: string[]; branchIds: string[] };
type RoleItem = { id: string; name: string; code: string };
type BranchItem = { id: string; code: string; name: string };

export function UsersScreen({ tenantId }: { tenantId: string }) {
  const { session } = useShell();
  const [items, setItems] = useState<UserItem[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<UserDetail | null>(null);
  const [login, setLogin] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const mutationHeaders = {
    "Content-Type": "application/json",
    "X-CSRF-Token": session.csrfToken,
  };

  const load = useCallback(async () => {
    const response = await fetch(`/api/t/${tenantId}/users`);
    const payload = (await response.json()) as {
      items?: UserItem[];
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudieron leer las cuentas."));
      return;
    }
    setError(null);
    setItems(payload.items ?? []);
    if (session.permissions.includes("core.roles.manage")) {
      const rolesResponse = await fetch(`/api/t/${tenantId}/roles`);
      const rolesPayload = (await rolesResponse.json()) as { items?: RoleItem[] };
      if (rolesResponse.ok) {
        setRoles(rolesPayload.items ?? []);
      }
    }
    if (session.permissions.includes("core.branches.manage") && session.branchId) {
      const branchesResponse = await fetch(`/api/t/${tenantId}/branches`, {
        headers: { "X-Branch-Id": session.branchId },
      });
      const branchesPayload = (await branchesResponse.json()) as { items?: BranchItem[] };
      if (branchesResponse.ok) {
        setBranches(branchesPayload.items ?? []);
      }
    } else {
      setBranches(session.branches);
    }
  }, [session, tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setLogin("");
    setDisplayName("");
    setRoleIds([]);
    setBranchIds(session.branchId ? [session.branchId] : []);
    setOpened(true);
  }

  async function openEdit(item: UserItem) {
    const response = await fetch(`/api/t/${tenantId}/users/${item.id}`);
    const payload = (await response.json()) as UserDetail & {
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo leer la cuenta."));
      return;
    }
    setEditing(payload);
    setLogin(payload.login);
    setDisplayName(payload.displayName);
    setRoleIds(payload.roleIds);
    setBranchIds(payload.branchIds);
    setReason("");
    setOpened(true);
  }

  async function save() {
    setPending(true);
    setError(null);
    try {
      const response = editing
        ? await fetch(`/api/t/${tenantId}/users/${editing.id}`, {
            method: "PATCH",
            headers: mutationHeaders,
            body: JSON.stringify({ displayName, roleIds, branchIds }),
          })
        : await fetch(`/api/t/${tenantId}/users`, {
            method: "POST",
            headers: mutationHeaders,
            body: JSON.stringify({ login, displayName, roleIds, branchIds }),
          });
      const payload = (await response.json()) as {
        temporaryPassword?: string;
        error?: { message?: string; request_id?: string };
      };
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo guardar la cuenta."));
        return;
      }
      setOpened(false);
      if (payload.temporaryPassword) {
        setTemporaryPassword(payload.temporaryPassword);
      }
      await load();
    } catch {
      setError("No se pudo guardar la cuenta.");
    } finally {
      setPending(false);
    }
  }

  async function changeStatus(block: boolean) {
    if (!editing) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/t/${tenantId}/users/${editing.id}/${block ? "block" : "unblock"}`,
        {
          method: "POST",
          headers: mutationHeaders,
          body: JSON.stringify({ reason }),
        },
      );
      const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo cambiar el bloqueo."));
        return;
      }
      setOpened(false);
      await load();
    } catch {
      setError("No se pudo cambiar el bloqueo.");
    } finally {
      setPending(false);
    }
  }

  async function resetPassword() {
    if (!editing) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/t/${tenantId}/users/${editing.id}/reset-password`, {
        method: "POST",
        headers: mutationHeaders,
        body: "{}",
      });
      const payload = (await response.json()) as {
        temporaryPassword?: string;
        error?: { message?: string; request_id?: string };
      };
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo restablecer la contraseña."));
        return;
      }
      setOpened(false);
      if (payload.temporaryPassword) {
        setTemporaryPassword(payload.temporaryPassword);
      }
    } catch {
      setError("No se pudo restablecer la contraseña.");
    } finally {
      setPending(false);
    }
  }

  return (
    <ScreenFrame
      permission="core.users.manage"
      title="Cuentas"
      error={error}
      actions={<Button onClick={openCreate}>Nueva cuenta</Button>}
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay cuentas."
        columns={[
          { key: "login", header: "Usuario", render: (item) => item.login },
          { key: "displayName", header: "Nombre", render: (item) => item.displayName },
          { key: "status", header: "Estado", render: (item) => item.status },
          {
            key: "actions",
            header: "Acciones",
            render: (item) => (
              <Button variant="default" onClick={() => void openEdit(item)}>
                Abrir
              </Button>
            ),
          },
        ]}
      />
      <RecordDialog
        opened={opened}
        onClose={() => setOpened(false)}
        title={editing ? "Ficha de cuenta" : "Nueva cuenta"}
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
          label="Usuario"
          value={login}
          onChange={(event) => setLogin(event.currentTarget.value)}
          disabled={Boolean(editing)}
          required
        />
        <TextInput
          label="Nombre visible"
          value={displayName}
          onChange={(event) => setDisplayName(event.currentTarget.value)}
          required
        />
        <MultiSelect
          label="Roles"
          data={roles.map((role) => ({ value: role.id, label: role.name }))}
          value={roleIds}
          onChange={setRoleIds}
        />
        <MultiSelect
          label="Sucursales"
          data={branches.map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
          value={branchIds}
          onChange={setBranchIds}
        />
        {editing ? (
          <>
            <TextInput
              label="Motivo de bloqueo o desbloqueo"
              value={reason}
              onChange={(event) => setReason(event.currentTarget.value)}
            />
            <Group>
              {editing.status === "activo" ? (
                <Button color="red" loading={pending} onClick={() => void changeStatus(true)}>
                  Bloquear
                </Button>
              ) : (
                <Button loading={pending} onClick={() => void changeStatus(false)}>
                  Desbloquear
                </Button>
              )}
              {session.permissions.includes("core.users.reset_password") ? (
                <Button variant="default" loading={pending} onClick={() => void resetPassword()}>
                  Restablecer contraseña
                </Button>
              ) : null}
            </Group>
          </>
        ) : null}
      </RecordDialog>
      <RecordDialog
        opened={Boolean(temporaryPassword)}
        onClose={() => setTemporaryPassword(null)}
        title="Contraseña temporal"
        actions={
          <Button onClick={() => setTemporaryPassword(null)}>Cerrar</Button>
        }
      >
        <Text>
          Esta contraseña se muestra una sola vez. Entrégala a la persona y no la vuelvas a
          consultar.
        </Text>
        <Text fw={700}>{temporaryPassword}</Text>
      </RecordDialog>
    </ScreenFrame>
  );
}
