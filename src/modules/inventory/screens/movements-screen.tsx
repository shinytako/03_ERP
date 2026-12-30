"use client";

import { Button, Group } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { formatDateTime } from "@/core/shell/format";
import { useShell } from "@/core/shell/shell-context";
import { StandardTable } from "@/core/shell/standard-table";
import type { MovementItem } from "../services/movements";
import { labelOf, movementLabel, requestJson } from "./client";
import { InventoryFrame } from "./inventory-frame";

export function MovementsScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const [items, setItems] = useState<MovementItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/t/${tenantId}/inventory/movements`;

  const load = useCallback(
    async (after: string | null) => {
      const result = await requestJson<{ items: MovementItem[]; next_cursor: string | null }>(
        `/api/t/${tenantId}/inventory/movements${after ? `?cursor=${after}` : ""}`,
        "No se pudieron leer los movimientos.",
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
    <InventoryFrame
      permission="inventory.movements.read"
      title="Movimientos"
      error={error}
      actions={
        session.permissions.includes("inventory.movements.draft") ? (
          <Button onClick={() => router.push(`${base}/new`)}>Nuevo movimiento</Button>
        ) : null
      }
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay movimientos en tus almacenes asignados."
        columns={[
          { key: "folio", header: "Folio", render: (item) => item.folio ?? "Sin folio" },
          {
            key: "type",
            header: "Tipo",
            render: (item) => movementLabel(item.movementType, item.adjustmentDirection),
          },
          { key: "warehouse", header: "Almacén", render: (item) => item.warehouseCode },
          { key: "reason", header: "Razón", render: (item) => item.reasonName },
          {
            key: "origin",
            header: "Origen",
            render: (item) =>
              item.originFolio
                ? `${labelOf(item.originType)} ${item.originFolio}`
                : labelOf(item.originType),
          },
          { key: "status", header: "Estado", render: (item) => item.status },
          {
            key: "confirmed",
            header: "Confirmado",
            render: (item) => (item.confirmedAt ? formatDateTime(item.confirmedAt) : "—"),
          },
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
      {cursor ? (
        <Group justify="center">
          <Button variant="default" onClick={() => void load(cursor)}>
            Ver más
          </Button>
        </Group>
      ) : null}
    </InventoryFrame>
  );
}
