"use client";

import { Button, Checkbox, Select, Text, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog, StandardRecord } from "@/core/shell/standard-record";

type CatalogDetail = {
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

function newOperationId(): string {
  return crypto.randomUUID();
}

export function CatalogRecordScreen({ tenantId, itemId }: { tenantId: string; itemId: string }) {
  const { session } = useShell();
  const [item, setItem] = useState<CatalogDetail | null>(null);
  const [units, setUnits] = useState<UnitItem[]>([]);
  const [classifications, setClassifications] = useState<ClassificationItem[]>([]);
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [itemType, setItemType] = useState<string | null>("producto");
  const [unitId, setUnitId] = useState<string | null>(null);
  const [classificationId, setClassificationId] = useState<string | null>(null);
  const [lotTracked, setLotTracked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voidOpen, setVoidOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);

  const mutationHeaders = {
    "Content-Type": "application/json",
    "X-CSRF-Token": session.csrfToken,
  };

  const load = useCallback(async () => {
    const [itemResponse, unitsResponse, classificationsResponse] = await Promise.all([
      fetch(`/api/t/${tenantId}/catalog/${itemId}`),
      fetch(`/api/t/${tenantId}/catalog/units`),
      fetch(`/api/t/${tenantId}/catalog/classifications`),
    ]);
    const payload = (await itemResponse.json()) as CatalogDetail & {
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
    if (!itemResponse.ok) {
      setError(trackingMessage(payload, "No se pudo leer el producto o servicio."));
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
    setItem(payload);
    setSku(payload.sku);
    setName(payload.name);
    setItemType(payload.itemType);
    setUnitId(payload.unitId);
    setClassificationId(payload.classificationId);
    setLotTracked(payload.lotTracked);
    setUnits((unitsPayload.items ?? []).filter((unit) => unit.status === "activa" || unit.id === payload.unitId));
    setClassifications(
      (classificationsPayload.items ?? []).filter(
        (classification) =>
          classification.status === "activa" || classification.id === payload.classificationId,
      ),
    );
  }, [itemId, tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function saveDraft() {
    setPending(true);
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/catalog/${itemId}`, {
      method: "PATCH",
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
    const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
    setPending(false);
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo guardar el producto o servicio."));
      return;
    }
    await load();
  }

  async function saveCorrection() {
    setPending(true);
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/catalog/${itemId}`, {
      method: "PATCH",
      headers: mutationHeaders,
      body: JSON.stringify({ name, unitId }),
    });
    const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
    setPending(false);
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo corregir el producto o servicio."));
      return;
    }
    await load();
  }

  async function postAction(path: string, body: Record<string, unknown>) {
    setPending(true);
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/catalog/${itemId}/${path}`, {
      method: "POST",
      headers: mutationHeaders,
      body: JSON.stringify(body),
    });
    const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
    setPending(false);
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo completar la operación."));
      return;
    }
    setVoidOpen(false);
    await load();
  }

  const isDraft = item?.status === "borrador";
  const isConfirmed = item?.status === "confirmado";
  const canDraft = session.permissions.includes("catalog.items.draft");
  const canEdit = session.permissions.includes("catalog.items.edit");
  const canConfirm = session.permissions.includes("catalog.items.confirm");
  const canDiscard = session.permissions.includes("catalog.items.discard");
  const canVoid = session.permissions.includes("catalog.items.void");
  const selectedClassification = classifications.find(
    (classification) => classification.id === classificationId,
  );

  return (
    <ScreenFrame permission="catalog.items.read" title="Ficha de producto/servicio" error={error}>
      {item ? (
        <StandardRecord
          actions={
            <>
              {isDraft && canDraft ? (
                <Button loading={pending} onClick={() => void saveDraft()}>
                  Guardar
                </Button>
              ) : null}
              {isConfirmed && canEdit ? (
                <Button loading={pending} onClick={() => void saveCorrection()}>
                  Corregir
                </Button>
              ) : null}
              {isDraft && canConfirm ? (
                <Button
                  loading={pending}
                  onClick={() => void postAction("confirm", { clientOperationId: newOperationId() })}
                >
                  Confirmar
                </Button>
              ) : null}
              {isDraft && canDiscard ? (
                <Button
                  variant="default"
                  loading={pending}
                  onClick={() => void postAction("discard", { clientOperationId: newOperationId() })}
                >
                  Descartar
                </Button>
              ) : null}
              {isConfirmed && canVoid ? (
                <Button variant="default" onClick={() => setVoidOpen(true)}>
                  Anular
                </Button>
              ) : null}
            </>
          }
        >
          <TextInput
            label="SKU"
            value={sku}
            disabled={!isDraft}
            onChange={(event) => setSku(event.currentTarget.value)}
          />
          <TextInput
            label="Nombre del producto/servicio"
            value={name}
            disabled={!isDraft && !(isConfirmed && canEdit)}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <Select
            label="Tipo"
            data={[
              { value: "producto", label: "Producto" },
              { value: "servicio", label: "Servicio" },
            ]}
            value={itemType}
            disabled={!isDraft}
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
            disabled={!isDraft && !(isConfirmed && canEdit)}
            onChange={setUnitId}
            allowDeselect={false}
          />
          <Checkbox
            label="Manejo de lote"
            checked={itemType === "servicio" ? false : lotTracked}
            disabled={!isDraft || itemType === "servicio"}
            onChange={(event) => setLotTracked(event.currentTarget.checked)}
          />
          <Select
            label="Clasificación"
            data={classifications.map((classification) => ({
              value: classification.id,
              label: `${classification.code} · ${classification.name}`,
            }))}
            value={classificationId}
            disabled={!isDraft}
            onChange={setClassificationId}
            allowDeselect={false}
          />
          <Text>
            Permite fabricación: {selectedClassification?.manufacturable ?? item.manufacturable ? "Sí" : "No"}
          </Text>
          <Text>Estado: {item.status}</Text>
        </StandardRecord>
      ) : null}
      <RecordDialog
        opened={voidOpen}
        onClose={() => setVoidOpen(false)}
        title="Anular producto/servicio"
        actions={
          <>
            <Button variant="default" onClick={() => setVoidOpen(false)}>
              Cancelar
            </Button>
            <Button
              loading={pending}
              onClick={() =>
                void postAction("void", { clientOperationId: newOperationId(), reason })
              }
            >
              Anular
            </Button>
          </>
        }
      >
        <TextInput
          label="Motivo"
          value={reason}
          onChange={(event) => setReason(event.currentTarget.value)}
        />
      </RecordDialog>
    </ScreenFrame>
  );
}
