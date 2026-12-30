"use client";

import { Button, Select, Text, Textarea, TextInput } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatDateTime } from "@/core/shell/format";
import { useShell } from "@/core/shell/shell-context";
import { StandardRecord } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";
import type { OrderRecord } from "../services/orders";
import type { ReportRecord } from "../services/reports";
import {
  branchText,
  formatDecimal,
  itemText,
  labelOf,
  partyText,
  requestAll,
  requestJson,
  sendJson,
  type PartyOption,
} from "./client";
import { DeliveryDialog } from "./delivery-dialog";
import { RepairsFrame } from "./repairs-frame";
import { ReportDialog } from "./report-dialog";
import { VoidDialog } from "./shared";

type Form = {
  partyId: string | null;
  equipmentDescription: string;
  brand: string;
  model: string;
  serialNumber: string;
  reportedIssue: string;
};

const EMPTY: Form = {
  partyId: null,
  equipmentDescription: "",
  brand: "",
  model: "",
  serialNumber: "",
  reportedIssue: "",
};

function formOf(record: OrderRecord): Form {
  return {
    partyId: record.partyId,
    equipmentDescription: record.equipmentDescription,
    brand: record.brand ?? "",
    model: record.model ?? "",
    serialNumber: record.serialNumber ?? "",
    reportedIssue: record.reportedIssue,
  };
}

type Dialog =
  | { kind: "report"; report: ReportRecord | null }
  | { kind: "delivery" }
  | { kind: "void"; title: string; note: string; url: string };

export function OrderRecordScreen({
  tenantId,
  orderId,
}: {
  tenantId: string;
  orderId: string | null;
}) {
  const router = useRouter();
  const { session } = useShell();
  const [record, setRecord] = useState<OrderRecord | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [parties, setParties] = useState<PartyOption[]>([]);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const operation = useRef<{ content: string; id: string } | null>(null);

  const can = (permission: string) => session.permissions.includes(`repairs.${permission}`);
  const canReadReports = can("reports.read");
  const base = `/api/t/${tenantId}/repairs`;
  const orderUrl = `${base}/orders/${orderId}`;
  const sameBranch = record === null || record.branchId === session.branchId;
  const isDraft = orderId === null || record?.status === "borrador";
  const editable = isDraft && can("orders.draft") && sameBranch;
  const confirmed = record?.status === "confirmado";
  const open = confirmed && record.delivery === null;

  const load = useCallback(async () => {
    if (!orderId) {
      return;
    }
    const url = `/api/t/${tenantId}/repairs/orders/${orderId}`;
    const [order, listed] = await Promise.all([
      requestJson<OrderRecord>(url, "No se pudo leer la orden."),
      canReadReports
        ? requestAll<ReportRecord>(`${url}/reports`, "No se pudieron leer los reportes.")
        : Promise.resolve({ ok: true as const, data: [] as ReportRecord[] }),
    ]);
    if (!order.ok) {
      setError(order.message);
      return;
    }
    setError(listed.ok ? null : listed.message);
    setRecord(order.data);
    setForm(formOf(order.data));
    setReports(listed.ok ? listed.data : []);
  }, [canReadReports, orderId, tenantId]);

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
      const result = await requestAll<PartyOption>(
        `/api/t/${tenantId}/parties`,
        "No se pudieron leer los terceros.",
      );
      if (result.ok) {
        setParties(result.data.filter((item) => item.status === "confirmado"));
      } else {
        setError(result.message);
      }
    })();
  }, [editable, tenantId]);

  function change(values: Partial<Form>) {
    setForm((current) => ({ ...current, ...values }));
  }

  function show(next: Dialog | null) {
    setError(null);
    setDialog(next);
  }

  async function save() {
    if (!form.partyId || !form.equipmentDescription.trim() || !form.reportedIssue.trim()) {
      setError("Elige el cliente, describe el equipo y captura la falla reportada.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await sendJson<OrderRecord>(
      session,
      orderId ? "PATCH" : "POST",
      orderId ? orderUrl : `${base}/orders`,
      {
        partyId: form.partyId,
        equipmentDescription: form.equipmentDescription,
        brand: form.brand || null,
        model: form.model || null,
        serialNumber: form.serialNumber || null,
        reportedIssue: form.reportedIssue,
      },
    );
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setRecord(result.data);
    setForm(formOf(result.data));
    if (!orderId) {
      router.replace(`/t/${tenantId}/repairs/orders/${result.data.id}`);
    }
  }

  /**
   * Confirmar, descartar, anular o entregar. Reintentar lo mismo reutiliza el identificador; otro
   * contenido recibe uno nuevo (000A §5 punto 11).
   */
  async function operate(url: string, body: Record<string, string> = {}) {
    const content = JSON.stringify([url, session.branchId, body]);
    if (operation.current?.content !== content) {
      operation.current = { content, id: crypto.randomUUID() };
    }
    setPending(true);
    setError(null);
    const result = await sendJson<unknown>(session, "POST", url, {
      clientOperationId: operation.current.id,
      ...body,
    });
    if (result.ok) {
      operation.current = null;
      setDialog(null);
      await load();
    } else {
      setError(result.message);
    }
    setPending(false);
  }

  const unsaved = record !== null && JSON.stringify(form) !== JSON.stringify(formOf(record));

  const actions = (
    <>
      {editable ? (
        <Button loading={pending} onClick={() => void save()}>
          Guardar
        </Button>
      ) : null}
      {record && isDraft && sameBranch && can("orders.confirm") ? (
        <Button
          loading={pending}
          disabled={unsaved}
          onClick={() => void operate(`${orderUrl}/confirm`)}
        >
          Confirmar
        </Button>
      ) : null}
      {record && isDraft && sameBranch && can("orders.discard") ? (
        <Button
          variant="default"
          loading={pending}
          onClick={() => void operate(`${orderUrl}/discard`)}
        >
          Descartar
        </Button>
      ) : null}
      {open && sameBranch && can("reports.draft") ? (
        <Button onClick={() => show({ kind: "report", report: null })}>Nuevo reporte</Button>
      ) : null}
      {record?.progress === "terminada" &&
      !record.hasDraftReports &&
      sameBranch &&
      can("deliveries.confirm") ? (
        <Button onClick={() => show({ kind: "delivery" })}>Registrar entrega</Button>
      ) : null}
      {record?.progress === "sin_reporte" && sameBranch && can("orders.void") ? (
        <Button
          variant="default"
          onClick={() =>
            show({
              kind: "void",
              title: "Anular orden",
              note: "Una orden con movimientos de almacén vigentes no se anula.",
              url: `${orderUrl}/void`,
            })
          }
        >
          Anular
        </Button>
      ) : null}
    </>
  );

  return (
    <RepairsFrame
      permission="repairs.orders.read"
      title={orderId ? `Orden ${record?.folio ?? ""}`.trim() : "Nueva orden"}
      error={dialog ? null : error}
    >
      {record && !sameBranch ? (
        <Text size="sm">
          Para operar esta orden, activa su sucursal: {branchText(session, record.branchId)}.
        </Text>
      ) : null}
      {editable && (orderId === null || record) ? (
        <StandardRecord actions={actions}>
          <Text size="sm">Sucursal: {branchText(session, record?.branchId ?? session.branchId)}</Text>
          <Select
            label="Cliente"
            data={parties.map((item) => ({ value: item.id, label: item.displayName }))}
            value={form.partyId}
            onChange={(value) => change({ partyId: value })}
            nothingFoundMessage="No hay terceros confirmados."
            searchable
            required
          />
          <Textarea
            label="Descripción del equipo"
            value={form.equipmentDescription}
            onChange={(event) => change({ equipmentDescription: event.currentTarget.value })}
            autosize
            required
          />
          <TextInput
            label="Marca"
            value={form.brand}
            onChange={(event) => change({ brand: event.currentTarget.value })}
          />
          <TextInput
            label="Modelo"
            value={form.model}
            onChange={(event) => change({ model: event.currentTarget.value })}
          />
          <TextInput
            label="Número de serie"
            value={form.serialNumber}
            onChange={(event) => change({ serialNumber: event.currentTarget.value })}
          />
          <Textarea
            label="Falla reportada"
            value={form.reportedIssue}
            onChange={(event) => change({ reportedIssue: event.currentTarget.value })}
            autosize
            minRows={2}
            required
          />
          {unsaved ? <Text size="sm">Guarda los cambios antes de confirmar.</Text> : null}
        </StandardRecord>
      ) : null}
      {!editable && record ? (
        <StandardRecord actions={actions}>
          <Text>Folio: {record.folio ?? "Sin folio"}</Text>
          <Text>Estado: {record.status}</Text>
          {record.progress ? <Text>Avance: {labelOf(record.progress)}</Text> : null}
          <Text>Sucursal: {branchText(session, record.branchId)}</Text>
          <Text>Cliente: {partyText(record.partyName)}</Text>
          <Text>Equipo: {record.equipmentDescription}</Text>
          <Text>Marca: {record.brand ?? "—"}</Text>
          <Text>Modelo: {record.model ?? "—"}</Text>
          <Text>Número de serie: {record.serialNumber ?? "—"}</Text>
          <Text>Falla reportada: {record.reportedIssue}</Text>
          <Text>Capturó: {record.authorName ?? "—"}</Text>
          {record.confirmedAt ? <Text>Confirmada: {formatDateTime(record.confirmedAt)}</Text> : null}
          {record.progress === "terminada" && record.hasDraftReports ? (
            <Text size="sm">
              Para registrar la entrega, antes confirma o descarta el borrador de reporte.
            </Text>
          ) : null}
        </StandardRecord>
      ) : null}
      {record?.delivery ? (
        <StandardRecord
          actions={
            sameBranch && can("deliveries.void") ? (
              <Button
                variant="default"
                onClick={() =>
                  show({
                    kind: "void",
                    title: "Anular entrega",
                    note: "La orden vuelve a terminada. Una entrega nueva llevará la fecha de su propio registro.",
                    url: `${orderUrl}/delivery/void`,
                  })
                }
              >
                Anular entrega
              </Button>
            ) : null
          }
        >
          <Text fw={600}>Entrega del equipo</Text>
          <Text>Factura: {record.delivery.invoiceRef}</Text>
          <Text>Medio de entrega: {record.delivery.deliveryMethod}</Text>
          <Text>Fecha de salida del taller: {formatDateTime(record.delivery.deliveredAt)}</Text>
          <Text>Registró: {record.delivery.authorName ?? "—"}</Text>
        </StandardRecord>
      ) : null}
      {record && canReadReports && !isDraft ? (
        <>
          <Text fw={600}>Reportes de taller</Text>
          {reports.length === 0 ? <Text size="sm">La orden no tiene reportes.</Text> : null}
          {reports.map((report) => (
            <ReportCard
              key={report.id}
              report={report}
              pending={pending}
              can={(action) => {
                if (!sameBranch || !can(`reports.${action}`)) {
                  return false;
                }
                // El borrador de una orden anulada todavía se puede descartar.
                return action === "discard" || open;
              }}
              onEdit={() => show({ kind: "report", report })}
              onConfirm={() => void operate(`${base}/reports/${report.id}/confirm`)}
              onDiscard={() => void operate(`${base}/reports/${report.id}/discard`)}
              onVoid={() =>
                show({
                  kind: "void",
                  title: "Anular reporte",
                  note: "Sus refacciones dejan de contar en la conciliación. Almacén no cambia.",
                  url: `${base}/reports/${report.id}/void`,
                })
              }
            />
          ))}
        </>
      ) : null}
      {dialog?.kind === "report" && orderId ? (
        <ReportDialog
          tenantId={tenantId}
          orderId={orderId}
          report={dialog.report}
          onClose={() => show(null)}
          onSaved={() => {
            show(null);
            void load();
          }}
        />
      ) : null}
      {dialog?.kind === "delivery" ? (
        <DeliveryDialog
          error={error}
          pending={pending}
          onClose={() => show(null)}
          onConfirm={(delivery) => void operate(`${orderUrl}/delivery`, delivery)}
        />
      ) : null}
      {dialog?.kind === "void" ? (
        <VoidDialog
          title={dialog.title}
          note={dialog.note}
          error={error}
          pending={pending}
          onClose={() => show(null)}
          onConfirm={(reason) => void operate(dialog.url, { reason })}
        />
      ) : null}
    </RepairsFrame>
  );
}

function ReportCard({
  report,
  pending,
  can,
  onEdit,
  onConfirm,
  onDiscard,
  onVoid,
}: {
  report: ReportRecord;
  pending: boolean;
  /** Tiene el permiso y la orden admite esa operación. */
  can: (action: "draft" | "confirm" | "discard" | "void") => boolean;
  onEdit: () => void;
  onConfirm: () => void;
  onDiscard: () => void;
  onVoid: () => void;
}) {
  const isDraft = report.status === "borrador";
  const complete = Boolean(report.workDone && report.result);
  return (
    <StandardRecord
      actions={
        <>
          {isDraft && can("draft") ? (
            <Button variant="default" onClick={onEdit}>
              Editar
            </Button>
          ) : null}
          {isDraft && complete && can("confirm") ? (
            <Button loading={pending} onClick={onConfirm}>
              Confirmar
            </Button>
          ) : null}
          {isDraft && can("discard") ? (
            <Button variant="default" loading={pending} onClick={onDiscard}>
              Descartar
            </Button>
          ) : null}
          {report.status === "confirmado" && can("void") ? (
            <Button variant="default" onClick={onVoid}>
              Anular
            </Button>
          ) : null}
        </>
      }
    >
      <Text fw={600}>
        {report.folio ?? "Sin folio"} · {report.status}
      </Text>
      <Text size="sm">
        Capturó {report.authorName ?? "—"} · {report.confirmedAt ? "Confirmado" : "Creado"}{" "}
        {formatDateTime(report.confirmedAt ?? report.createdAt)}
      </Text>
      <Text>Resultado: {labelOf(report.result)}</Text>
      <Text>Trabajo realizado: {report.workDone ?? "—"}</Text>
      {isDraft && !complete ? (
        <Text size="sm">Captura el trabajo realizado y el resultado para poder confirmar.</Text>
      ) : null}
      <StandardTable
        rows={report.lines}
        rowKey={(line) => line.id}
        emptyLabel="Sin refacciones ni servicios."
        columns={[
          { key: "item", header: "Artículo", render: (line) => itemText(line.sku, line.itemName) },
          { key: "quantity", header: "Cantidad", render: (line) => formatDecimal(line.quantity) },
          { key: "unit", header: "Unidad", render: (line) => line.unitCode ?? "—" },
        ]}
      />
    </StandardRecord>
  );
}
