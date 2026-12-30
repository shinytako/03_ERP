"use client";

import { Button, Group, Text } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { formatDateTime } from "@/core/shell/format";
import { useShell } from "@/core/shell/shell-context";
import { StandardTable } from "@/core/shell/standard-table";
import type { DayLoadRecord } from "../services/day-loads";
import type { PartyDaysRecord } from "../services/party-days";
import {
  branchText,
  formatDate,
  formatDecimal,
  labelOf,
  partyText,
  requestJson,
  sendJson,
} from "./client";
import { DayLoadDialog } from "./day-load-dialog";
import { FieldServiceFrame } from "./field-service-frame";
import { MoreButton, VoidDialog } from "./shared";

export function PartyDaysScreen({ tenantId, partyId }: { tenantId: string; partyId: string }) {
  const { session } = useShell();
  const [record, setRecord] = useState<PartyDaysRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  /** `new` abre una carga vacía; un registro abre su borrador. */
  const [editing, setEditing] = useState<DayLoadRecord | "new" | null>(null);
  const [voiding, setVoiding] = useState<DayLoadRecord | null>(null);

  const can = (action: string) => session.permissions.includes(`field_service.days.${action}`);

  const load = useCallback(
    async (after: string | null) => {
      const result = await requestJson<PartyDaysRecord>(
        `/api/t/${tenantId}/field-service/days/${partyId}${after ? `?cursor=${after}` : ""}`,
        "No se pudieron leer los días del cliente.",
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError(null);
      setRecord((current) =>
        after && current
          ? {
              ...result.data,
              ledger: {
                ...result.data.ledger,
                items: [...current.ledger.items, ...result.data.ledger.items],
              },
            }
          : result.data,
      );
    },
    [partyId, tenantId],
  );

  useEffect(() => {
    void (async () => {
      await load(null);
    })();
  }, [load]);

  async function act(id: string, action: string, body: Record<string, string> = {}) {
    setPending(true);
    const result = await sendJson<DayLoadRecord>(
      session,
      "POST",
      `/api/t/${tenantId}/field-service/day-loads/${id}/${action}`,
      { clientOperationId: crypto.randomUUID(), ...body },
    );
    setPending(false);
    setVoiding(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await load(null);
  }

  function loadActions(item: DayLoadRecord) {
    if (item.branchId !== session.branchId) {
      return item.status === "borrador" || item.status === "confirmado" ? (
        <Text size="sm">Activa su sucursal para operarla.</Text>
      ) : null;
    }
    return (
      <Group gap="xs">
        {item.status === "borrador" && can("draft") ? (
          <Button size="xs" variant="default" onClick={() => setEditing(item)}>
            Editar
          </Button>
        ) : null}
        {item.status === "borrador" && can("confirm") ? (
          <Button size="xs" loading={pending} onClick={() => void act(item.id, "confirm")}>
            Confirmar
          </Button>
        ) : null}
        {item.status === "borrador" && can("discard") ? (
          <Button
            size="xs"
            variant="default"
            loading={pending}
            onClick={() => void act(item.id, "discard")}
          >
            Descartar
          </Button>
        ) : null}
        {item.status === "confirmado" && can("void") ? (
          <Button size="xs" variant="default" onClick={() => setVoiding(item)}>
            Anular
          </Button>
        ) : null}
      </Group>
    );
  }

  return (
    <FieldServiceFrame
      permissions={["field_service.days.read"]}
      title={record ? `Días de ${partyText(record.partyName)}` : "Días del cliente"}
      error={error}
      actions={
        record && can("draft") ? (
          <Button onClick={() => setEditing("new")}>Nueva carga</Button>
        ) : null
      }
    >
      {record ? (
        <>
          <Text>
            Días disponibles: {formatDecimal(record.available)} · Próximo vencimiento:{" "}
            {formatDate(record.nextExpiry)} · Días vencidos: {formatDecimal(record.expired)}
          </Text>
          <Text fw={600}>Cargas</Text>
          <StandardTable
            rows={record.loads}
            rowKey={(item) => item.id}
            emptyLabel="El cliente no tiene cargas."
            columns={[
              { key: "folio", header: "Folio", render: (item) => item.folio ?? "Sin folio" },
              {
                key: "branch",
                header: "Sucursal",
                render: (item) => branchText(session, item.branchId),
              },
              { key: "days", header: "Días", render: (item) => formatDecimal(item.days) },
              { key: "left", header: "Saldo", render: (item) => formatDecimal(item.remaining) },
              {
                key: "expires",
                header: "Vencimiento",
                render: (item) => `${formatDate(item.expiresOn)}${item.expired ? " (vencida)" : ""}`,
              },
              { key: "reference", header: "Referencia", render: (item) => item.reference ?? "—" },
              { key: "status", header: "Estado", render: (item) => item.status },
              { key: "actions", header: "Acciones", render: loadActions },
            ]}
          />
          <Text fw={600}>Historial</Text>
          <StandardTable
            rows={record.ledger.items}
            rowKey={(item) => item.id}
            emptyLabel="El cliente no tiene historial."
            columns={[
              { key: "date", header: "Fecha", render: (item) => formatDateTime(item.createdAt) },
              { key: "type", header: "Movimiento", render: (item) => labelOf(item.entryType) },
              { key: "load", header: "Carga", render: (item) => item.loadFolio ?? "—" },
              { key: "report", header: "Reporte", render: (item) => item.reportFolio ?? "—" },
              { key: "days", header: "Días", render: (item) => formatDecimal(item.days) },
              {
                key: "after",
                header: "Saldo de la carga",
                render: (item) => formatDecimal(item.remainingAfter),
              },
            ]}
          />
          {record.ledger.next_cursor ? (
            <MoreButton onClick={() => void load(record.ledger.next_cursor)} />
          ) : null}
        </>
      ) : null}
      {editing && record ? (
        <DayLoadDialog
          tenantId={tenantId}
          party={{ id: partyId, name: record.partyName }}
          load={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load(null);
          }}
        />
      ) : null}
      {voiding ? (
        <VoidDialog
          title={`Anular carga ${voiding.folio ?? ""}`.trim()}
          note="Su saldo queda en cero. Una carga con días usados no se anula."
          pending={pending}
          onClose={() => setVoiding(null)}
          onConfirm={(reason) => void act(voiding.id, "void", { reason })}
        />
      ) : null}
    </FieldServiceFrame>
  );
}
