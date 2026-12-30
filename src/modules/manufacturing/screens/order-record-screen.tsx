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
  formatDifference,
  labelOf,
  productText,
  requestAll,
  requestJson,
  sendJson,
} from "./client";
import { ManufacturingFrame } from "./manufacturing-frame";
import { ReportDialog } from "./report-dialog";
import {
  formLinesOf,
  LinesEditor,
  linesBody,
  productChoices,
  useProducts,
  VoidDialog,
  type FormLine,
} from "./shared";

type Form = {
  productId: string | null;
  requestedQuantity: string;
  notes: string;
  lines: FormLine[];
};

const EMPTY: Form = { productId: null, requestedQuantity: "", notes: "", lines: [] };

function formOf(record: OrderRecord): Form {
  return {
    productId: record.productId,
    requestedQuantity: record.requestedQuantity,
    notes: record.notes ?? "",
    lines: formLinesOf(record.lines),
  };
}

function bodyOf(form: Form) {
  return {
    productId: form.productId,
    requestedQuantity: form.requestedQuantity.trim(),
    notes: form.notes || null,
    lines: linesBody(form.lines),
  };
}

type Dialog =
  | { kind: "report"; report: ReportRecord | null }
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
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const operation = useRef<{ content: string; id: string } | null>(null);

  const can = (permission: string) => session.permissions.includes(`manufacturing.${permission}`);
  const canReadReports = can("reports.read");
  const base = `/api/t/${tenantId}/manufacturing`;
  const orderUrl = `${base}/orders/${orderId}`;
  const sameBranch = record === null || record.branchId === session.branchId;
  const isDraft = orderId === null || record?.status === "borrador";
  const editable = isDraft && can("orders.draft") && sameBranch;
  const confirmed = record?.status === "confirmado";
  const finished = record?.progress === "terminada";
  const open = confirmed && !finished;
  const products = useProducts(tenantId, editable, setError);

  const load = useCallback(async () => {
    if (!orderId) {
      return;
    }
    const url = `/api/t/${tenantId}/manufacturing/orders/${orderId}`;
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

  function change(values: Partial<Form>) {
    setForm((current) => ({ ...current, ...values }));
  }

  function show(next: Dialog | null) {
    setError(null);
    setDialog(next);
  }

  async function save() {
    if (!form.productId || !form.requestedQuantity.trim()) {
      setError("Elige el producto y captura la cantidad pedida.");
      return;
    }
    if (form.lines.some((line) => !line.productId)) {
      setError("Elige el producto de cada insumo.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await sendJson<OrderRecord>(
      session,
      orderId ? "PATCH" : "POST",
      orderId ? orderUrl : `${base}/orders`,
      bodyOf(form),
    );
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setRecord(result.data);
    setForm(formOf(result.data));
    if (!orderId) {
      router.replace(`/t/${tenantId}/manufacturing/orders/${result.data.id}`);
    }
  }

  /**
   * Confirmar, descartar o anular. Reintentar lo mismo reutiliza el identificador; otro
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

  const unsaved =
    record !== null && JSON.stringify(bodyOf(form)) !== JSON.stringify(bodyOf(formOf(record)));
  const hasLines = (record?.lines.length ?? 0) > 0;
  const missingLines =
    record && isDraft && !hasLines ? (
      <Text size="sm">Agrega y guarda al menos un insumo previsto para poder confirmar.</Text>
    ) : null;

  const actions = (
    <>
      {editable ? (
        <Button loading={pending} onClick={() => void save()}>
          Guardar
        </Button>
      ) : null}
      {record && isDraft && hasLines && sameBranch && can("orders.confirm") ? (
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
    <ManufacturingFrame
      permission="manufacturing.orders.read"
      title={orderId ? `Orden ${record?.folio ?? ""}`.trim() : "Nueva orden"}
      error={dialog ? null : error}
    >
      {record && !sameBranch ? (
        <Text size="sm">
          Para operar esta orden, activa su sucursal: {branchText(session, record.branchId)}.
        </Text>
      ) : null}
      {editable ? (
        <StandardRecord actions={actions}>
          <Text size="sm">Sucursal: {branchText(session, record?.branchId ?? session.branchId)}</Text>
          {record ? (
            <Text size="sm">
              Estado: {record.status} · Capturó {record.authorName ?? "—"}
            </Text>
          ) : null}
          <Select
            label="Producto por fabricar"
            data={productChoices(
              products.filter((item) => item.manufacturable),
              form.productId,
              record ? productText(record.sku, record.productName) : undefined,
            )}
            value={form.productId}
            onChange={(value) => change({ productId: value })}
            nothingFoundMessage="No hay productos cuya clasificación permita fabricación."
            searchable
            required
          />
          <TextInput
            label="Cantidad pedida"
            inputMode="decimal"
            value={form.requestedQuantity}
            onChange={(event) => change({ requestedQuantity: event.currentTarget.value })}
            required
          />
          <Text fw={600}>Insumos previstos</Text>
          <Text size="sm">Captura la cantidad total prevista para toda la orden.</Text>
          <LinesEditor
            lines={form.lines}
            products={products}
            onChange={(update) =>
              setForm((current) => ({ ...current, lines: update(current.lines) }))
            }
          />
          <Textarea
            label="Notas"
            value={form.notes}
            onChange={(event) => change({ notes: event.currentTarget.value })}
            autosize
            minRows={2}
          />
          {missingLines}
          {unsaved ? <Text size="sm">Guarda los cambios antes de confirmar.</Text> : null}
        </StandardRecord>
      ) : null}
      {!editable && record ? (
        <StandardRecord actions={actions}>
          <Text>Folio: {record.folio ?? "Sin folio"}</Text>
          <Text>Estado: {record.status}</Text>
          {record.progress ? <Text>Avance: {labelOf(record.progress)}</Text> : null}
          <Text>Sucursal: {branchText(session, record.branchId)}</Text>
          <Text>Producto: {productText(record.sku, record.productName)}</Text>
          <Text>Unidad: {record.unitCode ?? "—"}</Text>
          <Text>Cantidad pedida: {formatDecimal(record.requestedQuantity)}</Text>
          {confirmed ? (
            <>
              <Text>Producido total: {formatDecimal(record.producedQuantity)}</Text>
              <Text>Diferencia de producción: {formatDifference(record.productionDifference)}</Text>
            </>
          ) : null}
          <Text>Notas: {record.notes ?? "—"}</Text>
          <Text>Capturó: {record.authorName ?? "—"}</Text>
          {record.confirmedAt ? <Text>Confirmada: {formatDateTime(record.confirmedAt)}</Text> : null}
          <Text fw={600}>Insumos</Text>
          <StandardTable
            rows={record.inputs}
            rowKey={(item) => item.productId}
            emptyLabel="Sin insumos previstos."
            columns={[
              {
                key: "product",
                header: "Insumo",
                render: (item) => productText(item.sku, item.productName),
              },
              { key: "unit", header: "Unidad", render: (item) => item.unitCode ?? "—" },
              {
                key: "planned",
                header: "Previsto",
                render: (item) => formatDecimal(item.plannedQuantity),
              },
              ...(confirmed
                ? [
                    {
                      key: "used",
                      header: "Usado total",
                      render: (item: OrderRecord["inputs"][number]) =>
                        formatDecimal(item.usedQuantity),
                    },
                    {
                      key: "difference",
                      header: "Diferencia de consumo",
                      render: (item: OrderRecord["inputs"][number]) =>
                        formatDifference(item.consumptionDifference),
                    },
                  ]
                : []),
            ]}
          />
          {missingLines}
          {finished ? (
            <Text size="sm">
              La orden está terminada. Para corregirla, anula primero su reporte final.
            </Text>
          ) : null}
        </StandardRecord>
      ) : null}
      {record && canReadReports && record.folio ? (
        <>
          <Text fw={600}>Reportes de producción</Text>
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
                if (action === "discard") {
                  return true;
                }
                // En una orden terminada solo se anula el reporte final.
                return open || (action === "void" && finished && report.reportType === "final");
              }}
              onEdit={() => show({ kind: "report", report })}
              onConfirm={() => void operate(`${base}/reports/${report.id}/confirm`)}
              onDiscard={() => void operate(`${base}/reports/${report.id}/discard`)}
              onVoid={() =>
                show({
                  kind: "void",
                  title: "Anular reporte",
                  note:
                    report.reportType === "final"
                      ? "Sus cantidades dejan de contar y la orden vuelve a admitir reportes. Almacén no cambia."
                      : "Sus cantidades dejan de contar. Almacén no cambia.",
                  url: `${base}/reports/${report.id}/void`,
                })
              }
            />
          ))}
        </>
      ) : null}
      {dialog?.kind === "report" && record ? (
        <ReportDialog
          tenantId={tenantId}
          order={record}
          report={dialog.report}
          onClose={() => show(null)}
          onSaved={() => {
            show(null);
            void load();
          }}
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
    </ManufacturingFrame>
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
  return (
    <StandardRecord
      actions={
        <>
          {isDraft && can("draft") ? (
            <Button variant="default" onClick={onEdit}>
              Editar
            </Button>
          ) : null}
          {isDraft && !report.confirmBlocker && can("confirm") ? (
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
      <Text>Tipo: {labelOf(report.reportType)}</Text>
      <Text>Cantidad producida: {formatDecimal(report.producedQuantity)}</Text>
      {report.notes ? <Text>Notas: {report.notes}</Text> : null}
      {report.confirmBlocker ? <Text size="sm">{report.confirmBlocker}</Text> : null}
      <StandardTable
        rows={report.lines}
        rowKey={(line) => line.id}
        emptyLabel="Sin insumos usados."
        columns={[
          {
            key: "product",
            header: "Insumo",
            render: (line) => productText(line.sku, line.productName),
          },
          { key: "quantity", header: "Cantidad", render: (line) => formatDecimal(line.quantity) },
          { key: "unit", header: "Unidad", render: (line) => line.unitCode ?? "—" },
        ]}
      />
    </StandardRecord>
  );
}
