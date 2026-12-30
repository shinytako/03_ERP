"use client";

import { Button, Select, Text, Textarea, TextInput } from "@mantine/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { formatDateTime } from "@/core/shell/format";
import { useShell } from "@/core/shell/shell-context";
import { StandardRecord } from "@/core/shell/standard-record";
import { OCCURRED_WINDOW_DAYS } from "../manifest";
import type { OrderRecord } from "../services/orders";
import type { ReportRecord } from "../services/reports";
import {
  branchText,
  fromLocalInput,
  labelOf,
  partyText,
  requestAll,
  requestJson,
  sendJson,
  toLocalInput,
  type ItemOption,
} from "./client";
import { FieldServiceFrame } from "./field-service-frame";
import {
  formLinesOf,
  linesBody,
  LinesEditor,
  LinesTable,
  VoidDialog,
  type FormLine,
} from "./shared";

type Form = {
  occurredAt: string;
  workDone: string;
  result: string | null;
  observations: string;
  receivedByName: string;
  lines: FormLine[];
};

function emptyForm(): Form {
  return {
    occurredAt: toLocalInput(new Date().toISOString()),
    workDone: "",
    result: null,
    observations: "",
    receivedByName: "",
    lines: [],
  };
}

function formOf(record: ReportRecord): Form {
  return {
    occurredAt: toLocalInput(record.occurredAt),
    workDone: record.workDone ?? "",
    result: record.result,
    observations: record.observations ?? "",
    receivedByName: record.receivedByName ?? "",
    lines: formLinesOf(record.lines),
  };
}

type OrderHead = { id: string; folio: string | null; partyName: string | null; branchId: string };

export function ReportRecordScreen({
  tenantId,
  reportId,
  orderId,
}: {
  tenantId: string;
  reportId: string | null;
  /** Orden de un reporte nuevo. */
  orderId: string | null;
}) {
  const router = useRouter();
  const { session } = useShell();
  const [record, setRecord] = useState<ReportRecord | null>(null);
  const [order, setOrder] = useState<OrderHead | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [items, setItems] = useState<ItemOption[] | null>(null);
  const [error, setError] = useState<string | null>(
    reportId || orderId ? null : "Crea el reporte desde la ficha de la orden.",
  );
  const [pending, setPending] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);

  const can = (action: string) => session.permissions.includes(`field_service.reports.${action}`);
  const isDraft = reportId === null || record?.status === "borrador";
  const operable = reportId === null || record?.operable === true;
  const sameBranch = order === null || order.branchId === session.branchId;
  const editable = isDraft && operable && can("draft") && order !== null && sameBranch;
  const base = `/api/t/${tenantId}/field-service`;

  const show = useCallback((data: ReportRecord) => {
    setRecord(data);
    setForm(formOf(data));
    setOrder({
      id: data.orderId,
      folio: data.orderFolio,
      partyName: data.partyName,
      branchId: data.branchId,
    });
  }, []);

  const load = useCallback(async () => {
    if (reportId) {
      const result = await requestJson<ReportRecord>(
        `/api/t/${tenantId}/field-service/reports/${reportId}`,
        "No se pudo leer el reporte.",
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError(null);
      show(result.data);
      return;
    }
    if (orderId) {
      const result = await requestJson<OrderRecord>(
        `/api/t/${tenantId}/field-service/orders/${orderId}`,
        "No se pudo leer la orden.",
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError(null);
      setOrder(result.data);
    }
  }, [orderId, reportId, show, tenantId]);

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
      const result = await requestAll<ItemOption>(
        `/api/t/${tenantId}/catalog`,
        "No se pudo leer el catálogo.",
      );
      if (!result.ok) {
        setError(result.message);
      }
      setItems(result.ok ? result.data.filter((item) => item.status === "confirmado") : []);
    })();
  }, [editable, tenantId]);

  function change(values: Partial<Form>) {
    setForm((current) => ({ ...current, ...values }));
  }

  async function send(method: "POST" | "PATCH", url: string, body: unknown) {
    setPending(true);
    setError(null);
    const result = await sendJson<ReportRecord>(session, method, url, body);
    setPending(false);
    setVoidOpen(false);
    if (!result.ok) {
      setError(result.message);
      return null;
    }
    show(result.data);
    return result.data;
  }

  async function save() {
    if (!form.occurredAt || form.lines.some((line) => !line.itemId)) {
      setError("Captura la fecha del hecho y elige el artículo de cada partida.");
      return;
    }
    const saved = await send(
      reportId ? "PATCH" : "POST",
      reportId ? `${base}/reports/${reportId}` : `${base}/orders/${orderId}/reports`,
      {
        occurredAt: fromLocalInput(form.occurredAt),
        workDone: form.workDone || null,
        result: form.result,
        observations: form.observations || null,
        receivedByName: form.receivedByName || null,
        lines: linesBody(form.lines),
      },
    );
    if (saved && !reportId) {
      router.replace(`/t/${tenantId}/field-service/reports/${saved.id}`);
    }
  }

  const act = (action: string, body: Record<string, string> = {}) =>
    void send("POST", `${base}/reports/${reportId}/${action}`, {
      clientOperationId: crypto.randomUUID(),
      ...body,
    });

  const unsaved = record !== null && JSON.stringify(form) !== JSON.stringify(formOf(record));
  const incomplete = !record?.workDone || !record.result;

  const actions = (
    <>
      {editable ? (
        <Button loading={pending} onClick={() => void save()}>
          Guardar
        </Button>
      ) : null}
      {record?.status === "borrador" && operable && can("confirm") ? (
        <Button
          loading={pending}
          disabled={unsaved || incomplete || !sameBranch}
          onClick={() => act("confirm")}
        >
          Confirmar
        </Button>
      ) : null}
      {record?.status === "borrador" && can("discard") && (operable || can("void")) ? (
        <Button
          variant="default"
          loading={pending}
          disabled={!sameBranch}
          onClick={() => act("discard")}
        >
          Descartar
        </Button>
      ) : null}
      {record?.status === "confirmado" && can("void") ? (
        <Button variant="default" disabled={!sameBranch} onClick={() => setVoidOpen(true)}>
          Anular
        </Button>
      ) : null}
      {order ? (
        <Button
          component={Link}
          href={`/t/${tenantId}/field-service/orders/${order.id}`}
          variant="default"
        >
          Ver orden
        </Button>
      ) : null}
    </>
  );

  return (
    <FieldServiceFrame
      permissions={["field_service.reports.read"]}
      title={reportId ? `Reporte ${record?.folio ?? ""}`.trim() : "Nuevo reporte"}
      error={error}
    >
      {order && !sameBranch ? (
        <Text size="sm">
          Para operar este reporte, activa su sucursal: {branchText(session, order.branchId)}.
        </Text>
      ) : null}
      {record?.status === "borrador" && !operable ? (
        <Text size="sm">
          Este borrador es de {record.authorName ?? "otra cuenta"}. Solo su autor lo opera, mientras
          sea el técnico responsable de la orden.
        </Text>
      ) : null}
      {editable && items ? (
        <StandardRecord actions={actions}>
          <Text>
            Orden {order.folio ?? "sin folio"} · {partyText(order.partyName)}
          </Text>
          <TextInput
            label="Fecha y hora del hecho"
            description={`Hora de Ciudad de México. No puede ser futura ni anterior a ${OCCURRED_WINDOW_DAYS} días.`}
            type="datetime-local"
            value={form.occurredAt}
            onChange={(event) => change({ occurredAt: event.currentTarget.value })}
            required
          />
          <Textarea
            label="Trabajo realizado"
            value={form.workDone}
            onChange={(event) => change({ workDone: event.currentTarget.value })}
            autosize
            minRows={3}
            required
          />
          <Select
            label="Resultado"
            data={["resuelto", "pendiente"].map((value) => ({ value, label: labelOf(value) }))}
            value={form.result}
            onChange={(value) => change({ result: value })}
            required
          />
          <Textarea
            label="Observaciones"
            value={form.observations}
            onChange={(event) => change({ observations: event.currentTarget.value })}
            autosize
          />
          <TextInput
            label="Nombre de quien recibe"
            value={form.receivedByName}
            onChange={(event) => change({ receivedByName: event.currentTarget.value })}
          />
          <LinesEditor
            title="Material y servicios usados"
            items={items}
            lines={form.lines}
            onChange={(lines) => change({ lines })}
          />
          <Text size="sm">
            {unsaved
              ? "Guarda los cambios antes de confirmar."
              : "Confirmar descuenta 1 día de servicio del cliente."}
          </Text>
        </StandardRecord>
      ) : null}
      {!editable && record ? (
        <StandardRecord actions={actions}>
          <Text>Folio: {record.folio ?? "Sin folio"}</Text>
          <Text>Estado: {record.status}</Text>
          <Text>
            Orden: {record.orderFolio ?? "Sin folio"} · {partyText(record.partyName)}
          </Text>
          <Text>Sucursal: {branchText(session, record.branchId)}</Text>
          <Text>Técnico: {record.authorName ?? "—"}</Text>
          <Text>Fecha del hecho: {formatDateTime(record.occurredAt)}</Text>
          {record.confirmedAt ? <Text>Confirmado: {formatDateTime(record.confirmedAt)}</Text> : null}
          <Text>Resultado: {labelOf(record.result)}</Text>
          <Text>Trabajo realizado: {record.workDone ?? "—"}</Text>
          <Text>Observaciones: {record.observations ?? "—"}</Text>
          <Text>Recibe: {record.receivedByName ?? "—"}</Text>
          <LinesTable title="Material y servicios usados" lines={record.lines} />
        </StandardRecord>
      ) : null}
      {voidOpen ? (
        <VoidDialog
          title="Anular reporte"
          note="El día regresa a la carga de la que salió. Los movimientos de Almacén no cambian."
          pending={pending}
          onClose={() => setVoidOpen(false)}
          onConfirm={(reason) => act("void", { reason })}
        />
      ) : null}
    </FieldServiceFrame>
  );
}
