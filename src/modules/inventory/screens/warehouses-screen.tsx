"use client";

import { Button, Group, MultiSelect, Select, Text, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";
import { requestAll, requestJson, type WarehouseOption } from "./client";
import { InventoryFrame } from "./inventory-frame";

type WarehouseDetail = WarehouseOption & { userIds: string[] };
type UserItem = { id: string; login: string; displayName: string };

export function WarehousesScreen({ tenantId }: { tenantId: string }) {
  const { session } = useShell();
  const [items, setItems] = useState<WarehouseOption[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<WarehouseOption | null>(null);
  const [assigning, setAssigning] = useState<WarehouseDetail | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState("activo");
  const [userIds, setUserIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);

  const canManage = session.permissions.includes("inventory.warehouses.manage");
  const canListUsers = session.permissions.includes("core.users.manage");
  const base = `/api/t/${tenantId}/inventory/warehouses`;
  const mutationHeaders = {
    "Content-Type": "application/json",
    "X-CSRF-Token": session.csrfToken,
  };

  const load = useCallback(async () => {
    const result = await requestAll<WarehouseOption>(
      `/api/t/${tenantId}/inventory/warehouses`,
      "No se pudieron leer los almacenes.",
    );
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    setItems(result.data);
    if (canManage && canListUsers) {
      const accounts = await requestAll<UserItem>(
        `/api/t/${tenantId}/users`,
        "No se pudieron leer las cuentas.",
      );
      if (accounts.ok) {
        setUsers(accounts.data);
      } else {
        setError(accounts.message);
      }
    }
  }, [canListUsers, canManage, tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  function openRecord(item: WarehouseOption | null) {
    setEditing(item);
    setCode(item?.code ?? "");
    setName(item?.name ?? "");
    setStatus(item?.status ?? "activo");
    setOpened(true);
  }

  async function openAssign(item: WarehouseOption) {
    const result = await requestJson<WarehouseDetail>(
      `${base}/${item.id}`,
      "No se pudo leer el almacén.",
    );
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setAssigning(result.data);
    setUserIds(result.data.userIds);
  }

  async function save() {
    setPending(true);
    setError(null);
    const result = await requestJson(
      editing ? `${base}/${editing.id}` : base,
      "No se pudo guardar el almacén.",
      {
        method: editing ? "PATCH" : "POST",
        headers: mutationHeaders,
        body: JSON.stringify(editing ? { name, status } : { code, name }),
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

  async function saveAssignment() {
    if (!assigning) {
      return;
    }
    setPending(true);
    setError(null);
    const result = await requestJson(
      `${base}/${assigning.id}/users`,
      "No se pudo asignar el almacén.",
      { method: "PUT", headers: mutationHeaders, body: JSON.stringify({ userIds }) },
    );
    setPending(false);
    setAssigning(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await load();
  }

  return (
    <InventoryFrame
      permission="inventory.warehouses.read"
      title="Almacenes"
      error={error}
      actions={canManage ? <Button onClick={() => openRecord(null)}>Nuevo almacén</Button> : null}
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel={canManage ? "No hay almacenes." : "No tienes almacenes asignados."}
        columns={[
          { key: "code", header: "Código", render: (item) => item.code },
          { key: "name", header: "Nombre", render: (item) => item.name },
          { key: "status", header: "Estado", render: (item) => item.status },
          {
            key: "assigned",
            header: "Asignado a tu cuenta",
            render: (item) => (item.assigned ? "Sí" : "No"),
          },
          {
            key: "actions",
            header: "Ficha",
            render: (item) => (
              <Group>
                <Button variant="subtle" onClick={() => openRecord(item)}>
                  Abrir
                </Button>
                {canManage && canListUsers ? (
                  <Button variant="default" onClick={() => void openAssign(item)}>
                    Asignar cuentas
                  </Button>
                ) : null}
              </Group>
            ),
          },
        ]}
      />
      <RecordDialog
        opened={opened}
        onClose={() => setOpened(false)}
        title={editing ? "Almacén" : "Nuevo almacén"}
        actions={
          <>
            <Button variant="default" onClick={() => setOpened(false)}>
              {canManage ? "Cancelar" : "Cerrar"}
            </Button>
            {canManage ? (
              <Button loading={pending} onClick={() => void save()}>
                Guardar
              </Button>
            ) : null}
          </>
        }
      >
        <TextInput
          label="Código"
          value={code}
          disabled={Boolean(editing)}
          onChange={(event) => setCode(event.currentTarget.value)}
          required
        />
        <TextInput
          label="Nombre"
          value={name}
          disabled={!canManage}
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
            disabled={!canManage}
            onChange={(value) => setStatus(value ?? "activo")}
            allowDeselect={false}
          />
        ) : (
          <Text size="sm">El código no se corrige después del alta.</Text>
        )}
      </RecordDialog>
      <RecordDialog
        opened={Boolean(assigning)}
        onClose={() => setAssigning(null)}
        title={`Asignar cuentas a ${assigning?.code ?? ""}`}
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
    </InventoryFrame>
  );
}
