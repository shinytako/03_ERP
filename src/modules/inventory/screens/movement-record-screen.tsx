"use client";

import { Button, Group, Select, Text, TextInput } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { formatDateTime } from "@/core/shell/format";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog, StandardRecord } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";
import type { MovementRecord } from "../services/movements";
import {
  formatDecimal,
  labelOf,
  movementLabel,
  productText,
  requestAll,
  requestJson,
  type OriginFolioOption,
  type ProductOption,
  type ReasonOption,
  type WarehouseOption,
} from "./client";
import { InventoryFrame } from "./inventory-frame";

type PartyOption = { id: string; displayName: string; status: string };

type Line = {
  key: string;
  productId: string | null;
  quantity: string;
  lotCode: string;
  unitCost: string;
};

type Form = {
  movementType: string;
  adjustmentDirection: string | null;
  reasonId: string | null;
  warehouseId: string | null;
  partyId: string | null;
  originType: string;
  originFolio: string;
  lines: Line[];
};

type Options = {
  warehouses: WarehouseOption[];
  reasons: ReasonOption[];
  products: ProductOption[];
  parties: PartyOption[];
};

function emptyLine(): Line {
  return { key: crypto.randomUUID(), productId: null, quantity: "", lotCode: "", unitCost: "" };
}

function folioOptions(items: OriginFolioOption[], current: string) {
  const data = items.map((item) => ({ value: item.folio, label: item.folio }));
  if (current && !data.some((item) => item.value === current)) {
    data.unshift({ value: current, label: current });
  }
  return data;
}

function emptyForm(): Form {
  return {
    movementType: "entrada",
    adjustmentDirection: null,
    reasonId: null,
    warehouseId: null,
    partyId: null,
    originType: "interno",
    originFolio: "",
    lines: [emptyLine()],
  };
}

function formOf(record: MovementRecord): Form {
  return {
    movementType: record.movementType,
    adjustmentDirection: record.adjustmentDirection,
    reasonId: record.reasonId,
    warehouseId: record.warehouseId,
    partyId: record.partyId,
    originType: record.originType,
    originFolio: record.originFolio ?? "",
    lines: record.lines.map((line) => ({
      key: line.id,
      productId: line.productId,
      quantity: line.quantity,
      lotCode: line.lotCode ?? "",
      unitCost: line.unitCost ?? "",
    })),
  };
}

export function MovementRecordScreen({
  tenantId,
  movementId,
}: {
  tenantId: string;
  movementId: string | null;
}) {
  const router = useRouter();
  const { session } = useShell();
  const [record, setRecord] = useState<MovementRecord | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [options, setOptions] = useState<Options | null>(null);
  const [originFolios, setOriginFolios] = useState<{ originType: string; items: OriginFolioOption[] }>({
    originType: "",
    items: [],
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [reason, setReason] = useState("");

  const can = (action: string) => session.permissions.includes(`inventory.movements.${action}`);
  const usesParties =
    session.permissions.includes("partners.parties.read") &&
    session.modules.some((item) => item.moduleKey === "partners" && item.status === "activo");
  const isDraft = movementId === null || record?.status === "borrador";
  const editable = isDraft && can("draft");
  const takesCost = form.movementType === "entrada" || form.adjustmentDirection === "aumento";
  const base = `/api/t/${tenantId}/inventory/movements`;

  const load = useCallback(async () => {
    if (!movementId) {
      return;
    }
    const result = await requestJson<MovementRecord>(
      `/api/t/${tenantId}/inventory/movements/${movementId}`,
      "No se pudo leer el movimiento.",
    );
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    setRecord(result.data);
    setForm(formOf(result.data));
  }, [movementId, tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  useEffect(() => {
    if (!editable) {
      return;
    }
    void (async () => {
      const [warehouses, reasons, products, parties] = await Promise.all([
        requestAll<WarehouseOption>(
          `/api/t/${tenantId}/inventory/warehouses`,
          "No se pudieron leer los almacenes.",
        ),
        requestAll<ReasonOption>(
          `/api/t/${tenantId}/inventory/reasons`,
          "No se pudieron leer las razones.",
        ),
        requestAll<ProductOption>(`/api/t/${tenantId}/catalog`, "No se pudo leer el catálogo."),
        usesParties
          ? requestAll<PartyOption>(`/api/t/${tenantId}/parties`, "No se pudieron leer los terceros.")
          : Promise.resolve({ ok: true as const, data: [] as PartyOption[] }),
      ]);
      for (const result of [warehouses, reasons, products, parties]) {
        if (!result.ok) {
          setError(result.message);
        }
      }
      setOptions({
        warehouses: warehouses.ok
          ? warehouses.data.filter((item) => item.assigned && item.status === "activo")
          : [],
        reasons: reasons.ok ? reasons.data : [],
        products: products.ok
          ? products.data.filter((item) => item.itemType === "producto" && item.status === "confirmado")
          : [],
        parties: parties.ok ? parties.data.filter((item) => item.status === "confirmado") : [],
      });
    })();
  }, [editable, tenantId, usesParties]);

  useEffect(() => {
    if (!editable || form.originType === "interno") {
      return;
    }
    const originType = form.originType;
    let cancelled = false;
    void (async () => {
      const result = await requestAll<OriginFolioOption>(
        `/api/t/${tenantId}/inventory/origin-folios?originType=${encodeURIComponent(originType)}`,
        "No se pudieron leer los folios de origen.",
      );
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        setOriginFolios({ originType, items: [] });
        setError(result.message);
        return;
      }
      setError(null);
      setOriginFolios({ originType, items: result.data });
    })();
    return () => {
      cancelled = true;
    };
  }, [editable, form.originType, tenantId]);

  function change(values: Partial<Form>) {
    setForm((current) => ({ ...current, ...values }));
  }

  function changeLine(key: string, values: Partial<Line>) {
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line) => (line.key === key ? { ...line, ...values } : line)),
    }));
  }

  function headers(): HeadersInit {
    return {
      "Content-Type": "application/json",
      "X-CSRF-Token": session.csrfToken,
      "X-Branch-Id": session.branchId ?? "",
    };
  }

  async function save() {
    if (!form.warehouseId || !form.reasonId || form.lines.some((line) => !line.productId)) {
      setError("Elige almacén, razón y producto en cada partida.");
      return;
    }
    if (form.originType !== "interno" && !form.originFolio) {
      setError("Elige el folio de origen.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await requestJson<MovementRecord>(
      movementId ? `${base}/${movementId}` : base,
      "No se pudo guardar el movimiento.",
      {
        method: movementId ? "PATCH" : "POST",
        headers: headers(),
        body: JSON.stringify({
          movementType: form.movementType,
          adjustmentDirection: form.movementType === "ajuste" ? form.adjustmentDirection : null,
          reasonId: form.reasonId,
          warehouseId: form.warehouseId,
          partyId: form.partyId,
          originType: form.originType,
          originFolio: form.originType === "interno" ? null : form.originFolio,
          lines: form.lines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity.trim(),
            lotCode: line.lotCode.trim() || null,
            unitCost: takesCost ? line.unitCost.trim() : null,
          })),
        }),
      },
    );
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (!movementId) {
      router.replace(`/t/${tenantId}/inventory/movements/${result.data.id}`);
      return;
    }
    setRecord(result.data);
    setForm(formOf(result.data));
  }

  async function postAction(action: string, body: Record<string, string> = {}) {
    setPending(true);
    setError(null);
    const result = await requestJson<MovementRecord>(
      `${base}/${movementId}/${action}`,
      "No se pudo completar la operación.",
      {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ clientOperationId: crypto.randomUUID(), ...body }),
      },
    );
    setPending(false);
    setVoidOpen(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setReason("");
    setRecord(result.data);
    setForm(formOf(result.data));
  }

  const unsaved = record !== null && JSON.stringify(form) !== JSON.stringify(formOf(record));
  const branch = session.branches.find((item) => item.id === session.branchId);
  const recordBranch = session.branches.find((item) => item.id === record?.branchId);

  const actions = (
    <>
      {editable ? (
        <Button loading={pending} onClick={() => void save()}>
          Guardar
        </Button>
      ) : null}
      {record?.status === "borrador" && can("confirm") ? (
        <Button loading={pending} disabled={unsaved} onClick={() => void postAction("confirm")}>
          Confirmar
        </Button>
      ) : null}
      {record?.status === "borrador" && can("discard") ? (
        <Button variant="default" loading={pending} onClick={() => void postAction("discard")}>
          Descartar
        </Button>
      ) : null}
      {record?.status === "confirmado" &&
      record.movementType !== "contra-movimiento" &&
      can("void") ? (
        <Button variant="default" onClick={() => setVoidOpen(true)}>
          Anular
        </Button>
      ) : null}
    </>
  );

  return (
    <InventoryFrame
      permission="inventory.movements.read"
      title={movementId ? `Movimiento ${record?.folio ?? ""}`.trim() : "Nuevo movimiento"}
      error={error}
    >
      {editable && options ? (
        <StandardRecord actions={actions}>
          <Text size="sm">
            Folio en la sucursal activa: {branch ? `${branch.code} · ${branch.name}` : "sin sucursal"}
          </Text>
          <Select
            label="Tipo"
            data={["entrada", "salida", "ajuste"].map((value) => ({ value, label: labelOf(value) }))}
            value={form.movementType}
            onChange={(value) =>
              change({
                movementType: value ?? "entrada",
                adjustmentDirection: value === "ajuste" ? "aumento" : null,
              })
            }
            allowDeselect={false}
          />
          {form.movementType === "ajuste" ? (
            <Select
              label="Sentido"
              data={["aumento", "disminucion"].map((value) => ({ value, label: labelOf(value) }))}
              value={form.adjustmentDirection}
              onChange={(value) => change({ adjustmentDirection: value })}
              allowDeselect={false}
            />
          ) : null}
          <Select
            label="Almacén"
            placeholder="Solo almacenes asignados y activos"
            data={options.warehouses.map((item) => ({
              value: item.id,
              label: `${item.code} · ${item.name}`,
            }))}
            value={form.warehouseId}
            onChange={(value) => change({ warehouseId: value })}
            nothingFoundMessage="No tienes almacenes asignados."
            searchable
            required
          />
          <Select
            label="Razón"
            data={options.reasons
              .filter((item) => item.status === "activa" || item.id === record?.reasonId)
              .map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))}
            value={form.reasonId}
            onChange={(value) => change({ reasonId: value })}
            searchable
            required
          />
          {usesParties ? (
            <Select
              label="Tercero (opcional)"
              data={options.parties.map((item) => ({ value: item.id, label: item.displayName }))}
              value={form.partyId}
              onChange={(value) => change({ partyId: value })}
              searchable
              clearable
            />
          ) : null}
          <Select
            label="Origen"
            data={["interno", "field_service", "repair", "manufacturing"].map((value) => ({
              value,
              label: labelOf(value),
            }))}
            value={form.originType}
            onChange={(value) => change({ originType: value ?? "interno", originFolio: "" })}
            allowDeselect={false}
          />
          {form.originType === "interno" ? null : (
            <Select
              label="Folio de origen"
              placeholder="Elige un folio"
              data={folioOptions(
                originFolios.originType === form.originType ? originFolios.items : [],
                form.originFolio,
              )}
              value={form.originFolio || null}
              onChange={(value) => change({ originFolio: value ?? "" })}
              searchable
              required
              allowDeselect={false}
              nothingFoundMessage="No hay folios de ese origen."
            />
          )}
          <Text fw={600}>Partidas</Text>
          {form.lines.map((line) => {
            const product = options.products.find((item) => item.id === line.productId);
            return (
              <Group key={line.key} align="flex-end">
                <Select
                  label="Producto"
                  data={options.products.map((item) => ({
                    value: item.id,
                    label: `${item.sku} · ${item.name}`,
                  }))}
                  value={line.productId}
                  onChange={(value) => changeLine(line.key, { productId: value, lotCode: "" })}
                  searchable
                  required
                />
                <TextInput
                  label="Cantidad"
                  inputMode="decimal"
                  value={line.quantity}
                  onChange={(event) => changeLine(line.key, { quantity: event.currentTarget.value })}
                  required
                />
                {product?.lotTracked ? (
                  <TextInput
                    label="Lote"
                    value={line.lotCode}
                    onChange={(event) => changeLine(line.key, { lotCode: event.currentTarget.value })}
                    required
                  />
                ) : null}
                {takesCost ? (
                  <TextInput
                    label="Costo unitario"
                    inputMode="decimal"
                    value={line.unitCost}
                    onChange={(event) =>
                      changeLine(line.key, { unitCost: event.currentTarget.value })
                    }
                    required
                  />
                ) : null}
                <Button
                  variant="default"
                  disabled={form.lines.length === 1}
                  onClick={() => change({ lines: form.lines.filter((item) => item.key !== line.key) })}
                >
                  Quitar
                </Button>
              </Group>
            );
          })}
          <Group>
            <Button
              variant="default"
              onClick={() => change({ lines: [...form.lines, emptyLine()] })}
            >
              Agregar partida
            </Button>
          </Group>
          {unsaved ? <Text size="sm">Guarda los cambios antes de confirmar.</Text> : null}
        </StandardRecord>
      ) : null}
      {!editable && record ? (
        <StandardRecord actions={actions}>
          <Text>Folio: {record.folio ?? "Sin folio"}</Text>
          <Text>Estado: {record.status}</Text>
          <Text>Tipo: {movementLabel(record.movementType, record.adjustmentDirection)}</Text>
          <Text>
            Almacén: {record.warehouseCode} · {record.warehouseName}
          </Text>
          <Text>
            Sucursal del folio:{" "}
            {recordBranch ? `${recordBranch.code} · ${recordBranch.name}` : "Sucursal no asignada a tu cuenta"}
          </Text>
          <Text>
            Razón: {record.reasonCode} · {record.reasonName}
          </Text>
          <Text>
            Origen: {labelOf(record.originType)} {record.originFolio ?? ""}
          </Text>
          {record.partyId ? (
            <Text>Tercero: {record.partyName ?? "No disponible en Terceros"}</Text>
          ) : null}
          {record.confirmedAt ? <Text>Confirmado: {formatDateTime(record.confirmedAt)}</Text> : null}
          {record.reversalFolio ? <Text>Contra-movimiento: {record.reversalFolio}</Text> : null}
          {record.reversedFolio ? <Text>Revierte el movimiento: {record.reversedFolio}</Text> : null}
          <StandardTable
            rows={record.lines}
            rowKey={(line) => line.id}
            columns={[
              {
                key: "product",
                header: "Producto",
                render: (line) => productText(line.sku, line.productName),
              },
              { key: "lot", header: "Lote", render: (line) => line.lotCode ?? "—" },
              { key: "quantity", header: "Cantidad", render: (line) => formatDecimal(line.quantity) },
              {
                key: "cost",
                header: "Costo unitario",
                render: (line) => formatDecimal(line.unitCost),
              },
              { key: "amount", header: "Importe", render: (line) => formatDecimal(line.lineAmount) },
            ]}
          />
        </StandardRecord>
      ) : null}
      <RecordDialog
        opened={voidOpen}
        onClose={() => setVoidOpen(false)}
        title="Anular movimiento"
        actions={
          <>
            <Button variant="default" onClick={() => setVoidOpen(false)}>
              Cancelar
            </Button>
            <Button loading={pending} onClick={() => void postAction("void", { reason })}>
              Anular
            </Button>
          </>
        }
      >
        <Text size="sm">Se genera un contra-movimiento con folio propio.</Text>
        <TextInput
          label="Motivo"
          value={reason}
          onChange={(event) => setReason(event.currentTarget.value)}
          required
        />
      </RecordDialog>
    </InventoryFrame>
  );
}
