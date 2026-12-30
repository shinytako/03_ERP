"use client";

import { Switch } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { StandardTable } from "@/core/shell/standard-table";

const MODULE_LABELS: Record<string, string> = {
  core: "Núcleo",
  partners: "Terceros",
  catalog: "Productos/Servicios",
  inventory: "Almacén",
  field_service: "Servicio técnico",
  repairs: "Reparaciones",
  manufacturing: "Fabricaciones",
};

type ModuleItem = { moduleKey: string; status: string };

export function ModulesScreen({ tenantId }: { tenantId: string }) {
  const { session, reload } = useShell();
  const [items, setItems] = useState<ModuleItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch(`/api/t/${tenantId}/modules`);
    const payload = (await response.json()) as {
      items?: ModuleItem[];
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudieron leer los módulos."));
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

  async function toggle(item: ModuleItem, checked: boolean) {
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/modules`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": session.csrfToken,
      },
      body: JSON.stringify({
        moduleKey: item.moduleKey,
        status: checked ? "activo" : "inactivo",
      }),
    });
    const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo cambiar el módulo."));
      return;
    }
    await load();
    await reload();
  }

  return (
    <ScreenFrame permission="core.modules.manage" title="Módulos" error={error}>
      <StandardTable
        rows={items}
        rowKey={(item) => item.moduleKey}
        emptyLabel="No hay módulos."
        columns={[
          {
            key: "module",
            header: "Módulo",
            render: (item) => MODULE_LABELS[item.moduleKey] ?? item.moduleKey,
          },
          { key: "status", header: "Estado", render: (item) => item.status },
          {
            key: "active",
            header: "Activo",
            render: (item) => (
              <Switch
                checked={item.status === "activo"}
                disabled={item.moduleKey === "core"}
                onChange={(event) => void toggle(item, event.currentTarget.checked)}
                aria-label={`Activar ${MODULE_LABELS[item.moduleKey] ?? item.moduleKey}`}
              />
            ),
          },
        ]}
      />
    </ScreenFrame>
  );
}
