"use client";

import { Button } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useShell } from "@/core/shell/shell-context";
import { StandardTable } from "@/core/shell/standard-table";
import type { OrderItem } from "../services/orders";
import { branchText, formatDate, labelOf, partyText, requestJson, type Page } from "./client";
import { FieldServiceFrame, ORDER_READ } from "./field-service-frame";
import { MoreButton } from "./shared";

export function OrdersScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const [items, setItems] = useState<OrderItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/t/${tenantId}/field-service/orders`;

  const load = useCallback(
    async (after: string | null) => {
      const result = await requestJson<Page<OrderItem>>(
        `/api/t/${tenantId}/field-service/orders${after ? `?cursor=${after}` : ""}`,
        "No se pudieron leer las órdenes.",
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
      permissions={ORDER_READ}
      title="Órdenes de servicio"
      error={error}
      actions={
        session.permissions.includes("field_service.orders.draft") ? (
          <Button onClick={() => router.push(`${base}/new`)}>Nueva orden</Button>
        ) : null
      }
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay órdenes que puedas consultar."
        columns={[
          { key: "folio", header: "Folio", render: (item) => item.folio ?? "Sin folio" },
          { key: "party", header: "Cliente", render: (item) => partyText(item.partyName) },
          { key: "branch", header: "Sucursal", render: (item) => branchText(session, item.branchId) },
          {
            key: "technician",
            header: "Técnico",
            render: (item) => item.technicianName ?? "Sin asignar",
          },
          {
            key: "scheduled",
            header: "Fecha programada",
            render: (item) => formatDate(item.scheduledOn),
          },
          { key: "status", header: "Estado", render: (item) => item.status },
          { key: "progress", header: "Avance", render: (item) => labelOf(item.progress) },
          {
            key: "open",
            header: "Ficha",
            render: (item) => (
              <Button variant="subtle" onClick={() => router.push(`${base}/${item.id}`)}>
                Abrir
              </Button>
            ),
          },
        ]}
      />
      {cursor ? <MoreButton onClick={() => void load(cursor)} /> : null}
    </FieldServiceFrame>
  );
}
