"use client";

import { Button } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { formatDateTime } from "@/core/shell/format";
import { useShell } from "@/core/shell/shell-context";
import { StandardTable } from "@/core/shell/standard-table";
import type { OrderItem } from "../services/orders";
import { branchText, labelOf, partyText, requestJson, type Page } from "./client";
import { RepairsFrame } from "./repairs-frame";
import { MoreButton } from "./shared";

export function OrdersScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const [items, setItems] = useState<OrderItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/t/${tenantId}/repairs/orders`;

  const load = useCallback(
    async (after: string | null) => {
      const result = await requestJson<Page<OrderItem>>(
        `/api/t/${tenantId}/repairs/orders${after ? `?cursor=${after}` : ""}`,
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
    <RepairsFrame
      permission="repairs.orders.read"
      title="Órdenes de reparación"
      error={error}
      actions={
        session.permissions.includes("repairs.orders.draft") ? (
          <Button onClick={() => router.push(`${base}/new`)}>Nueva orden</Button>
        ) : null
      }
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay órdenes en tus sucursales."
        columns={[
          { key: "folio", header: "Folio", render: (item) => item.folio ?? "Sin folio" },
          { key: "party", header: "Cliente", render: (item) => partyText(item.partyName) },
          { key: "equipment", header: "Equipo", render: (item) => item.equipmentDescription },
          { key: "serial", header: "Número de serie", render: (item) => item.serialNumber ?? "—" },
          { key: "branch", header: "Sucursal", render: (item) => branchText(session, item.branchId) },
          {
            key: "date",
            header: "Fecha",
            render: (item) => formatDateTime(item.confirmedAt ?? item.createdAt),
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
    </RepairsFrame>
  );
}
