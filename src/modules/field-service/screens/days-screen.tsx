"use client";

import { Button } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useShell } from "@/core/shell/shell-context";
import { StandardTable } from "@/core/shell/standard-table";
import type { DayPartyItem } from "../services/days";
import { formatDate, formatDecimal, partyText, requestJson, type Page } from "./client";
import { DayLoadDialog } from "./day-load-dialog";
import { FieldServiceFrame } from "./field-service-frame";
import { MoreButton } from "./shared";

export function DaysScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const [items, setItems] = useState<DayPartyItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const base = `/t/${tenantId}/field-service/days`;

  const load = useCallback(
    async (after: string | null) => {
      const result = await requestJson<Page<DayPartyItem>>(
        `/api/t/${tenantId}/field-service/days${after ? `?cursor=${after}` : ""}`,
        "No se pudieron leer los días disponibles.",
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError(null);
      setItems((current) => (after ? [...current, ...result.data.items] : result.data.items));
      setCursor(result.data.next_cursor);
    },
    [tenantId],
  );

  useEffect(() => {
    void (async () => {
      await load(null);
    })();
  }, [load]);

  return (
    <FieldServiceFrame
      permissions={["field_service.days.read"]}
      title="Días disponibles"
      error={error}
      actions={
        session.permissions.includes("field_service.days.draft") ? (
          <Button onClick={() => setCreateOpen(true)}>Nueva carga</Button>
        ) : null
      }
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="Ningún cliente tiene cargas de días."
        columns={[
          { key: "party", header: "Cliente", render: (item) => partyText(item.partyName) },
          {
            key: "available",
            header: "Días disponibles",
            render: (item) => formatDecimal(item.available),
          },
          {
            key: "next",
            header: "Próximo vencimiento",
            render: (item) => formatDate(item.nextExpiry),
          },
          { key: "expired", header: "Días vencidos", render: (item) => formatDecimal(item.expired) },
          {
            key: "open",
            header: "Detalle",
            render: (item) => (
              <Button variant="subtle" onClick={() => router.push(`${base}/${item.partyId}`)}>
                Abrir
              </Button>
            ),
          },
        ]}
      />
      {cursor ? <MoreButton onClick={() => void load(cursor)} /> : null}
      {createOpen ? (
        <DayLoadDialog
          tenantId={tenantId}
          onClose={() => setCreateOpen(false)}
          onSaved={(saved) => router.push(`${base}/${saved.partyId}`)}
        />
      ) : null}
    </FieldServiceFrame>
  );
}
