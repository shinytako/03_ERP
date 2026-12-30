"use client";

import { Button, Group, Select, Text, TextInput } from "@mantine/core";
import Link from "next/link";
import { useState } from "react";
import { formatDateTime } from "@/core/shell/format";
import { useShell } from "@/core/shell/shell-context";
import { StandardRecord } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";
import type { ReconciliationItem } from "../services/reconciliation";
import {
  branchText,
  formatDecimal,
  formatDifference,
  labelOf,
  productText,
  requestJson,
  todayInput,
  type Page,
} from "./client";
import { ManufacturingFrame } from "./manufacturing-frame";
import { MoreButton } from "./shared";

/** Solo consulta: nada se corrige ni se guarda desde aquí. */
export function ReconciliationScreen({ tenantId }: { tenantId: string }) {
  const { session } = useShell();
  const [from, setFrom] = useState(() => `${todayInput().slice(0, 8)}01`);
  const [to, setTo] = useState(todayInput);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [page, setPage] = useState<Page<ReconciliationItem> | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const canOpenOrder = session.permissions.includes("manufacturing.orders.read");

  async function request(search: string, append: boolean) {
    setPending(true);
    setError(null);
    const response = await requestJson<Page<ReconciliationItem>>(
      `/api/t/${tenantId}/manufacturing/reconciliation?${search}`,
      "No se pudo leer la conciliación.",
    );
    setPending(false);
    if (!response.ok) {
      setError(response.message);
      if (!append) {
        setPage(null);
      }
      return;
    }
    setPage((current) =>
      append && current
        ? { ...response.data, items: [...current.items, ...response.data.items] }
        : response.data,
    );
  }

  function consult() {
    if (!from || !to) {
      setError("Elige el rango de fechas.");
      return;
    }
    const search = new URLSearchParams({ from, to });
    if (branchId) {
      search.set("branchId", branchId);
    }
    if (result) {
      search.set("result", result);
    }
    setQuery(search.toString());
    void request(search.toString(), false);
  }

  return (
    <ManufacturingFrame
      permission="manufacturing.reconciliation.read"
      title="Conciliación con Almacén"
      error={error}
    >
      <Group align="flex-end">
        <TextInput
          label="Confirmada desde"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.currentTarget.value)}
          required
        />
        <TextInput
          label="Confirmada hasta"
          type="date"
          value={to}
          onChange={(event) => setTo(event.currentTarget.value)}
          required
        />
        <Select
          label="Sucursal"
          placeholder="Todas las asignadas"
          data={session.branches.map((item) => ({
            value: item.id,
            label: `${item.code} · ${item.name}`,
          }))}
          value={branchId}
          onChange={setBranchId}
          clearable
        />
        <Select
          label="Resultado"
          placeholder="Todos"
          data={["conciliada", "con_diferencia", "por_revisar"].map((value) => ({
            value,
            label: labelOf(value),
          }))}
          value={result}
          onChange={setResult}
          clearable
        />
        <Button loading={pending} onClick={consult}>
          Consultar
        </Button>
      </Group>
      {page ? null : <Text size="sm">Elige el rango y consulta.</Text>}
      {page?.items.length === 0 ? (
        <Text size="sm">
          {page.next_cursor
            ? "Aún no hay coincidencias. Usa Ver más para seguir buscando en el rango."
            : "No hay órdenes confirmadas con ese filtro."}
        </Text>
      ) : null}
      {page?.items.map((order) => (
        <StandardRecord
          key={order.id}
          actions={
            canOpenOrder ? (
              <Button
                component={Link}
                href={`/t/${tenantId}/manufacturing/orders/${order.orderId}`}
                variant="default"
              >
                Ver orden
              </Button>
            ) : null
          }
        >
          <Text fw={600}>
            {order.folio} · {labelOf(order.result)}
          </Text>
          <Text size="sm">
            Avance: {labelOf(order.progress)} · {branchText(session, order.branchId)} · Confirmada{" "}
            {formatDateTime(order.confirmedAt)}
          </Text>
          <Text fw={600}>Producto terminado</Text>
          <StandardTable
            rows={[order.finishedProduct]}
            rowKey={(item) => item.productId}
            columns={[
              {
                key: "product",
                header: "Producto",
                render: (item) => productText(item.sku, item.productName),
              },
              { key: "unit", header: "Unidad", render: (item) => item.unitCode ?? "—" },
              { key: "produced", header: "Producido", render: (item) => formatDecimal(item.produced) },
              {
                key: "net",
                header: "Neto que entró a almacén",
                render: (item) => formatDecimal(item.net),
              },
              {
                key: "difference",
                header: "Diferencia",
                render: (item) => formatDifference(item.difference),
              },
            ]}
          />
          <Text fw={600}>Insumos</Text>
          <StandardTable
            rows={order.inputs}
            rowKey={(item) => item.productId}
            emptyLabel="Sin insumos usados ni movimientos."
            columns={[
              {
                key: "product",
                header: "Insumo",
                render: (item) => productText(item.sku, item.productName),
              },
              { key: "unit", header: "Unidad", render: (item) => item.unitCode ?? "—" },
              { key: "used", header: "Usado", render: (item) => formatDecimal(item.used) },
              {
                key: "net",
                header: "Neto que salió de almacén",
                render: (item) => formatDecimal(item.net),
              },
              {
                key: "difference",
                header: "Diferencia",
                render: (item) => formatDifference(item.difference),
              },
            ]}
          />
          <Text size="sm">Movimientos: {order.movementFolios.join(", ") || "ninguno"}</Text>
          {order.adjustmentFolios.length > 0 ? (
            <Text size="sm">
              Ajustes vigentes: {order.adjustmentFolios.join(", ")}. No están sumados en las
              cantidades.
            </Text>
          ) : null}
        </StandardRecord>
      ))}
      {page?.next_cursor ? (
        <MoreButton
          pending={pending}
          onClick={() => void request(`${query}&cursor=${page.next_cursor}`, true)}
        />
      ) : null}
    </ManufacturingFrame>
  );
}
