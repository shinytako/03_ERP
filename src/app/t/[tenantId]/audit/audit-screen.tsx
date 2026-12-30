"use client";

import { Button, Group, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { formatDateTime } from "@/core/shell/format";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { StandardTable } from "@/core/shell/standard-table";

type AuditItem = {
  id: string;
  actorUserId: string;
  action: string;
  entity: string;
  entityId: string | null;
  reason: string | null;
  createdAt: string;
};

export function AuditScreen({ tenantId }: { tenantId: string }) {
  const [items, setItems] = useState<AuditItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [entity, setEntity] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (entity.trim()) {
      params.set("entity", entity.trim());
    }
    if (action.trim()) {
      params.set("action", action.trim());
    }
    if (from) {
      params.set("from", new Date(from).toISOString());
    }
    if (to) {
      params.set("to", new Date(to).toISOString());
    }
    const query = params.toString();
    const response = await fetch(`/api/t/${tenantId}/audit-logs${query ? `?${query}` : ""}`);
    const payload = (await response.json()) as {
      items?: AuditItem[];
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo leer la bitácora."));
      return;
    }
    setError(null);
    setItems(payload.items ?? []);
  }, [action, entity, from, tenantId, to]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  return (
    <ScreenFrame
      permission="core.audit.read"
      title="Bitácora"
      error={error}
      actions={
        <Button onClick={() => void load()}>Consultar</Button>
      }
    >
      <Group>
        <TextInput
          label="Entidad"
          value={entity}
          onChange={(event) => setEntity(event.currentTarget.value)}
        />
        <TextInput
          label="Acción"
          value={action}
          onChange={(event) => setAction(event.currentTarget.value)}
        />
        <TextInput
          label="Desde"
          type="datetime-local"
          value={from}
          onChange={(event) => setFrom(event.currentTarget.value)}
        />
        <TextInput
          label="Hasta"
          type="datetime-local"
          value={to}
          onChange={(event) => setTo(event.currentTarget.value)}
        />
      </Group>
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay movimientos en la bitácora."
        columns={[
          { key: "createdAt", header: "Fecha", render: (item) => formatDateTime(item.createdAt) },
          { key: "action", header: "Acción", render: (item) => item.action },
          { key: "entity", header: "Entidad", render: (item) => item.entity },
          { key: "reason", header: "Motivo", render: (item) => item.reason ?? "" },
        ]}
      />
    </ScreenFrame>
  );
}
