"use client";

import { Button, Checkbox, Select, TextInput } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";

type CatalogItem = {
  id: string;
  sku: string;
  name: string;
  itemType: string;
  unitId: string;
  unitCode: string;
  lotTracked: boolean;
  classificationId: string;
  classificationCode: string;
  classificationName: string;
  manufacturable: boolean;
  status: string;
};

type UnitItem = {
  id: string;
  code: string;
  name: string;
  status: string;
};

type ClassificationItem = {
  id: string;
  code: string;
  name: string;
  manufacturable: boolean;
  status: string;
};

export function CatalogScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [units, setUnits] = useState<UnitItem[]>([]);
  const [classifications, setClassifications] = useState<ClassificationItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [itemType, setItemType] = useState<string | null>("producto");
  const [unitId, setUnitId] = useState<string | null>(null);
  const [classificationId, setClassificationId] = useState<string | null>(null);
  const [lotTracked, setLotTracked] = useState(false);
  const [pending, setPending] = useState(false);

  const mutationHeaders = {
    "Content-Type": "application/json",
    "X-CSRF-Token": session.csrfToken,
  };

  const load = useCallback(async () => {
    const [itemsResponse, unitsResponse, classificationsResponse] = await Promise.all([
      fetch(`/api/t/${tenantId}/catalog`),
      fetch(`/api/t/${tenantId}/catalog/units`),
      fetch(`/api/t/${tenantId}/catalog/classifications`),
    ]);
    const itemsPayload = (await itemsResponse.json()) as {
      items?: CatalogItem[];
      error?: { message?: string; request_id?: string };
    };
    const unitsPayload = (await unitsResponse.json()) as {
      items?: UnitItem[];
      error?: { message?: string; request_id?: string };
    };
    const classificationsPayload = (await classificationsResponse.json()) as {
      items?: ClassificationItem[];
      error?: { message?: string; request_id?: string };
    };
    if (!itemsResponse.ok) {
      setError(trackingMessage(itemsPayload, "No se pudo leer el padrón de productos y servicios."));
      return;
    }
    if (!unitsResponse.ok) {
      setError(trackingMessage(unitsPayload, "No se pudieron leer las unidades."));
      return;
    }
    if (!classificationsResponse.ok) {
      setError(trackingMessage(classificationsPayload, "No se pudieron leer las clasificaciones."));
      return;
    }
    setError(null);
    setItems(itemsPayload.items ?? []);
    const activeUnits = (unitsPayload.items ?? []).filter((unit) => unit.status === "activa");
    setUnits(activeUnits);
    setUnitId((current) => current ?? activeUnits[0]?.id ?? null);
    const activeClassifications = (classificationsPayload.items ?? []).filter(
      (classification) => classification.status === "activa",
    );
    setClassifications(activeClassifications);
    setClassificationId((current) => current ?? activeClassifications[0]?.id ?? null);
  }, [tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function saveItem() {
    setPending(true);
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/catalog`, {
      method: "POST",
      headers: mutationHeaders,
      body: JSON.stringify({
        sku,
        name,
        itemType,
        unitId,
        lotTracked: itemType === "servicio" ? false : lotTracked,
        classificationId,
      }),
    });
    const payload = (await response.json()) as CatalogItem & {
      error?: { message?: string; request_id?: string };
    };
    setPending(false);
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo guardar el producto o servicio."));
      return;
    }
    setOpened(false);
    setSku("");
    setName("");
    setLotTracked(false);
    await load();
    router.push(`/t/${tenantId}/catalog/${payload.id}`);
  }

  const canDraft = session.permissions.includes("catalog.items.draft");
  const canImport = session.permissions.includes("catalog.items.import");
  const moduleActive = session.modules.some(
    (module) => module.moduleKey === "catalog" && module.status === "activo",
  );

  if (!moduleActive) {
    return (
      <ScreenFrame
        permission="catalog.items.read"
        title="Productos/Servicios"
        error="Ese módulo no está activo."
      >
        {null}
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame
      permission="catalog.items.read"
      title="Productos/Servicios"
      error={error}
      actions={
        <>
          <Button variant="default" onClick={() => router.push(`/t/${tenantId}/catalog/units`)}>
            Unidades
          </Button>
          <Button
            variant="default"
            onClick={() => router.push(`/t/${tenantId}/catalog/classifications`)}
          >
            Clasificaciones
          </Button>
          {canImport ? (
            <Button variant="default" onClick={() => router.push(`/t/${tenantId}/catalog/import`)}>
              Importar
            </Button>
          ) : null}
          {canDraft ? (
            <Button onClick={() => setOpened(true)}>Nuevo producto/servicio</Button>
          ) : null}
        </>
      }
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay productos ni servicios."
        columns={[
          { key: "sku", header: "SKU", render: (item) => item.sku },
          { key: "name", header: "Nombre", render: (item) => item.name },
          {
            key: "type",
            header: "Tipo",
            render: (item) => (item.itemType === "producto" ? "Producto" : "Servicio"),
          },
          { key: "unit", header: "Unidad", render: (item) => item.unitCode },
          { key: "lot", header: "Manejo de lote", render: (item) => (item.lotTracked ? "Sí" : "No") },
          {
            key: "classification",
            header: "Clasificación",
            render: (item) => item.classificationCode,
          },
          { key: "status", header: "Estado", render: (item) => item.status },
          {
            key: "open",
            header: "Ficha",
            render: (item) => (
              <Button variant="subtle" onClick={() => router.push(`/t/${tenantId}/catalog/${item.id}`)}>
                Abrir
              </Button>
            ),
          },
        ]}
      />
      <RecordDialog
        opened={opened}
        onClose={() => setOpened(false)}
        title="Nuevo producto/servicio"
        actions={
          <>
            <Button variant="default" onClick={() => setOpened(false)}>
              Cancelar
            </Button>
            <Button loading={pending} onClick={() => void saveItem()}>
              Guardar
            </Button>
          </>
        }
      >
        <TextInput label="SKU" value={sku} onChange={(event) => setSku(event.currentTarget.value)} />
        <TextInput
          label="Nombre del producto/servicio"
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <Select
          label="Tipo"
          data={[
            { value: "producto", label: "Producto" },
            { value: "servicio", label: "Servicio" },
          ]}
          value={itemType}
          onChange={(value) => {
            setItemType(value);
            if (value === "servicio") {
              setLotTracked(false);
            }
          }}
          allowDeselect={false}
        />
        <Select
          label="Unidad"
          data={units.map((unit) => ({ value: unit.id, label: `${unit.code} · ${unit.name}` }))}
          value={unitId}
          onChange={setUnitId}
          allowDeselect={false}
        />
        <Checkbox
          label="Manejo de lote"
          checked={itemType === "servicio" ? false : lotTracked}
          disabled={itemType === "servicio"}
          onChange={(event) => setLotTracked(event.currentTarget.checked)}
        />
        <Select
          label="Clasificación"
          data={classifications.map((classification) => ({
            value: classification.id,
            label: `${classification.code} · ${classification.name}`,
          }))}
          value={classificationId}
          onChange={setClassificationId}
          allowDeselect={false}
        />
      </RecordDialog>
    </ScreenFrame>
  );
}
