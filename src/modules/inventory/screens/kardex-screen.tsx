"use client";

import { Button, Group, Select, Text, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { formatDateTime } from "@/core/shell/format";
import { useShell } from "@/core/shell/shell-context";
import { StandardTable } from "@/core/shell/standard-table";
import type { DetailedKardexItem, SimpleKardexItem } from "../services/kardex";
import {
  formatDecimal,
  labelOf,
  productText,
  requestAll,
  requestJson,
  type ProductOption,
  type WarehouseOption,
} from "./client";
import { InventoryFrame } from "./inventory-frame";

type Page =
  | { view: "simple"; items: SimpleKardexItem[]; next_cursor: string | null }
  | { view: "detallada"; items: DetailedKardexItem[]; next_cursor: string | null };

function merge(current: Page | null, next: Page): Page {
  if (current?.view === "simple" && next.view === "simple") {
    return { ...next, items: [...current.items, ...next.items] };
  }
  if (current?.view === "detallada" && next.view === "detallada") {
    return { ...next, items: [...current.items, ...next.items] };
  }
  return next;
}

export function KardexScreen({ tenantId }: { tenantId: string }) {
  const { session } = useShell();
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [view, setView] = useState<string | null>(null);
  const [warehouseId, setWarehouseId] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [lotCode, setLotCode] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState<Page | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const canReadWarehouses = session.permissions.includes("inventory.warehouses.read");
  const canReadCatalog = session.permissions.includes("catalog.items.read");

  const loadOptions = useCallback(async () => {
    if (canReadWarehouses) {
      const result = await requestAll<WarehouseOption>(
        `/api/t/${tenantId}/inventory/warehouses`,
        "No se pudieron leer los almacenes.",
      );
      if (result.ok) {
        setWarehouses(result.data.filter((item) => item.assigned));
      } else {
        setError(result.message);
      }
    }
    if (canReadCatalog) {
      const result = await requestAll<ProductOption>(
        `/api/t/${tenantId}/catalog`,
        "No se pudo leer el catálogo.",
      );
      if (result.ok) {
        setProducts(result.data.filter((item) => item.itemType === "producto"));
      } else {
        setError(result.message);
      }
    }
  }, [canReadCatalog, canReadWarehouses, tenantId]);

  useEffect(() => {
    void (async () => {
      await loadOptions();
    })();
  }, [loadOptions]);

  async function request(search: string, append: boolean) {
    setPending(true);
    setError(null);
    const result = await requestJson<Page>(
      `/api/t/${tenantId}/inventory/kardex?${search}`,
      "No se pudo leer el kardex.",
    );
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setPage((current) => (append ? merge(current, result.data) : result.data));
  }

  function consult() {
    if (!view) {
      setError("Elige la vista simple o detallada.");
      return;
    }
    const search = new URLSearchParams({ view });
    const filters = {
      warehouseId,
      productId,
      lotCode: lotCode.trim(),
      ...(view === "detallada" ? { from, to } : {}),
    };
    for (const [key, value] of Object.entries(filters)) {
      if (value) {
        search.set(key, value);
      }
    }
    setQuery(search.toString());
    void request(search.toString(), false);
  }

  return (
    <InventoryFrame permission="inventory.kardex.read" title="Kardex" error={error}>
      <Group align="flex-end">
        <Select
          label="Vista"
          placeholder="Elige una vista"
          data={[
            { value: "simple", label: "Simple" },
            { value: "detallada", label: "Detallada" },
          ]}
          value={view}
          onChange={setView}
          allowDeselect={false}
          required
        />
        <Select
          label="Almacén"
          placeholder="Todos los asignados"
          data={warehouses.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))}
          value={warehouseId}
          onChange={setWarehouseId}
          searchable
          clearable
        />
        <Select
          label="Producto"
          placeholder="Todos"
          data={products.map((item) => ({ value: item.id, label: `${item.sku} · ${item.name}` }))}
          value={productId}
          onChange={setProductId}
          searchable
          clearable
        />
        <TextInput
          label="Lote"
          value={lotCode}
          onChange={(event) => setLotCode(event.currentTarget.value)}
        />
        {view === "detallada" ? (
          <>
            <TextInput
              label="Desde"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.currentTarget.value)}
            />
            <TextInput
              label="Hasta"
              type="date"
              value={to}
              onChange={(event) => setTo(event.currentTarget.value)}
            />
          </>
        ) : null}
        <Button loading={pending} onClick={consult}>
          Consultar
        </Button>
      </Group>
      {page ? null : <Text size="sm">Elige una vista y consulta.</Text>}
      {page?.view === "simple" ? (
        <StandardTable
          rows={page.items}
          rowKey={(item) => item.id}
          emptyLabel="No hay existencias con ese filtro."
          columns={[
            { key: "warehouse", header: "Almacén", render: (item) => item.warehouseCode },
            {
              key: "product",
              header: "Producto",
              render: (item) => productText(item.sku, item.productName),
            },
            { key: "lot", header: "Lote", render: (item) => item.lotCode ?? "—" },
            { key: "quantity", header: "Existencia", render: (item) => formatDecimal(item.quantity) },
            {
              key: "cost",
              header: "Costo promedio",
              render: (item) => formatDecimal(item.unitCost),
            },
            {
              key: "value",
              header: "Valor de existencia",
              render: (item) => formatDecimal(item.stockValue),
            },
          ]}
        />
      ) : null}
      {page?.view === "detallada" ? (
        <StandardTable
          rows={page.items}
          rowKey={(item) => item.id}
          emptyLabel="No hay movimientos con ese filtro."
          columns={[
            { key: "date", header: "Fecha", render: (item) => formatDateTime(item.createdAt) },
            { key: "folio", header: "Folio", render: (item) => item.folio },
            { key: "type", header: "Tipo", render: (item) => labelOf(item.movementType) },
            { key: "warehouse", header: "Almacén", render: (item) => item.warehouseCode },
            {
              key: "product",
              header: "Producto",
              render: (item) => productText(item.sku, item.productName),
            },
            { key: "lot", header: "Lote", render: (item) => item.lotCode ?? "—" },
            { key: "reason", header: "Razón", render: (item) => item.reasonName },
            {
              key: "origin",
              header: "Origen",
              render: (item) =>
                item.originFolio
                  ? `${labelOf(item.originType)} ${item.originFolio}`
                  : labelOf(item.originType),
            },
            {
              key: "in",
              header: "Entrada",
              render: (item) => (item.flow === "entrada" ? formatDecimal(item.quantity) : "—"),
            },
            {
              key: "out",
              header: "Salida",
              render: (item) => (item.flow === "salida" ? formatDecimal(item.quantity) : "—"),
            },
            { key: "balance", header: "Saldo", render: (item) => formatDecimal(item.balanceQuantity) },
            {
              key: "cost",
              header: "Costo unitario",
              render: (item) => formatDecimal(item.unitCost),
            },
            { key: "amount", header: "Importe", render: (item) => formatDecimal(item.lineAmount) },
          ]}
        />
      ) : null}
      {page?.next_cursor ? (
        <Group justify="center">
          <Button
            variant="default"
            loading={pending}
            onClick={() => void request(`${query}&cursor=${page.next_cursor}`, true)}
          >
            Ver más
          </Button>
        </Group>
      ) : null}
    </InventoryFrame>
  );
}
