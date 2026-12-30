"use client";

import { Button, Select, Text, Textarea, TextInput } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { formatDateTime } from "@/core/shell/format";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog, StandardRecord } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";
import { NO_DAYS_MESSAGE } from "../manifest";
import type { OrderRecord } from "../services/orders";
import type { ReportItem } from "../services/reports";
import {
  branchText,
  formatDate,
  formatDecimal,
  labelOf,
  partyText,
  requestAll,
  requestJson,
  sendJson,
  type ItemOption,
  type PartyOption,
  type UserOption,
} from "./client";
import { FieldServiceFrame, ORDER_READ } from "./field-service-frame";
import {
  formLinesOf,
  linesBody,
  LinesEditor,
  LinesTable,
  VoidDialog,
  type FormLine,
} from "./shared";

type Form = {
  partyId: string | null;
  description: string;
  serviceAddress: string;
  siteContact: string;
  scheduledOn: string;
  lines: FormLine[];
};

const EMPTY: Form = {
  partyId: null,
  description: "",
  serviceAddress: "",
  siteContact: "",
  scheduledOn: "",
  lines: [],
};

function formOf(record: OrderRecord): Form {
  return {
    partyId: record.partyId,
    description: record.description,
    serviceAddress: record.serviceAddress ?? "",
    siteContact: record.siteContact ?? "",
    scheduledOn: record.scheduledOn ?? "",
    lines: formLinesOf(record.lines),
  };
}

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
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [options, setOptions] = useState<{ parties: PartyOption[]; items: ItemOption[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);

  const can = (permission: string) => session.permissions.includes(`field_service.${permission}`);
  const canReadReports = can("reports.read");
  const status = orderId === null ? "borrador" : record?.status;
  const sameBranch = record === null || record.branchId === session.branchId;
  const editable = status === "borrador" && can("orders.draft") && sameBranch;
  const base = `/api/t/${tenantId}/field-service/orders`;

  const load = useCallback(async () => {
    if (!orderId) {
      return;
    }
    const url = `/api/t/${tenantId}/field-service/orders/${orderId}`;
    const [order, visits] = await Promise.all([
      requestJson<OrderRecord>(url, "No se pudo leer la orden."),
      canReadReports
        ? requestAll<ReportItem>(`${url}/reports`, "No se pudieron leer los reportes.")
        : Promise.resolve({ ok: true as const, data: [] as ReportItem[] }),
    ]);
    if (!order.ok) {
      setError(order.message);
      return;
    }
    setError(visits.ok ? null : visits.message);
    setRecord(order.data);
    setForm(formOf(order.data));
    setReports(visits.ok ? visits.data : []);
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
      const [parties, items] = await Promise.all([
        requestAll<PartyOption>(`/api/t/${tenantId}/parties`, "No se pudieron leer los terceros."),
        requestAll<ItemOption>(`/api/t/${tenantId}/catalog`, "No se pudo leer el catálogo."),
      ]);
      for (const result of [parties, items]) {
        if (!result.ok) {
          setError(result.message);
        }
      }
      setOptions({
        parties: parties.ok ? parties.data.filter((item) => item.status === "confirmado") : [],
        items: items.ok ? items.data.filter((item) => item.status === "confirmado") : [],
      });
    })();
  }, [editable, tenantId]);

  function change(values: Partial<Form>) {
    setForm((current) => ({ ...current, ...values }));
  }

  async function send(method: "POST" | "PATCH" | "PUT", url: string, body: unknown) {
    setPending(true);
    setError(null);
    const result = await sendJson<OrderRecord>(session, method, url, body);
    setPending(false);
    setVoidOpen(false);
    setAssignOpen(false);
    if (!result.ok) {
      setError(result.message);
      return null;
    }
    setRecord(result.data);
    setForm(formOf(result.data));
    return result.data;
  }

  async function save() {
    if (!form.partyId || !form.description.trim() || form.lines.some((line) => !line.itemId)) {
      setError("Elige el cliente, describe el servicio y elige el artículo de cada partida.");
      return;
    }
    const saved = await send(orderId ? "PATCH" : "POST", orderId ? `${base}/${orderId}` : base, {
      partyId: form.partyId,
      description: form.description,
      serviceAddress: form.serviceAddress || null,
      siteContact: form.siteContact || null,
      scheduledOn: form.scheduledOn || null,
      lines: linesBody(form.lines),
    });
    if (saved && !orderId) {
      router.replace(`/t/${tenantId}/field-service/orders/${saved.id}`);
    }
  }

  const act = (action: string, body: Record<string, string> = {}) =>
    void send("POST", `${base}/${orderId}/${action}`, {
      clientOperationId: crypto.randomUUID(),
      ...body,
    });

  const unsaved = record !== null && JSON.stringify(form) !== JSON.stringify(formOf(record));
  const isResponsible = record?.technicianId === session.user.id;
  const canAssign =
    can("orders.assign") &&
    session.permissions.includes("core.users.manage") &&
    (record?.status === "borrador" || record?.status === "confirmado");
  const confirmed = record?.status === "confirmado";

  const actions = (
    <>
      {editable ? (
        <Button loading={pending} onClick={() => void save()}>
          Guardar
        </Button>
      ) : null}
      {record?.status === "borrador" && can("orders.confirm") ? (
        <Button
          loading={pending}
          disabled={unsaved || !sameBranch}
          onClick={() => act("confirm")}
        >
          Confirmar
        </Button>
      ) : null}
      {confirmed && isResponsible && can("reports.draft") ? (
        <Button
          disabled={!record.hasUsableDays || !sameBranch}
          onClick={() => router.push(`/t/${tenantId}/field-service/reports/new?order=${record.id}`)}
        >
          Nuevo reporte
        </Button>
      ) : null}
      {canAssign ? (
        <Button
          variant="default"
          disabled={unsaved || !sameBranch}
          onClick={() => setAssignOpen(true)}
        >
          {record?.technicianId ? "Reasignar técnico" : "Asignar técnico"}
        </Button>
      ) : null}
      {record?.status === "borrador" && can("orders.discard") ? (
        <Button
          variant="default"
          loading={pending}
          disabled={!sameBranch}
          onClick={() => act("discard")}
        >
          Descartar
        </Button>
      ) : null}
      {confirmed && can("orders.void") ? (
        <Button variant="default" disabled={!sameBranch} onClick={() => setVoidOpen(true)}>
          Anular
        </Button>
      ) : null}
    </>
  );

  return (
    <FieldServiceFrame
      permissions={ORDER_READ}
      title={orderId ? `Orden ${record?.folio ?? ""}`.trim() : "Nueva orden"}
      error={error}
    >
      {confirmed && !record.hasUsableDays ? <Text role="status">{NO_DAYS_MESSAGE}</Text> : null}
      {record && !sameBranch ? (
        <Text size="sm">
          Para operar esta orden, activa su sucursal: {branchText(session, record.branchId)}.
        </Text>
      ) : null}
      {editable && options ? (
        <StandardRecord actions={actions}>
          <Text size="sm">Sucursal: {branchText(session, record?.branchId ?? session.branchId)}</Text>
          {record ? (
            <Text size="sm">
              Técnico: {record.technicianName ?? "Sin asignar"} · Días disponibles del cliente:{" "}
              {formatDecimal(record.availableDays)}
            </Text>
          ) : null}
          <Select
            label="Cliente"
            data={options.parties.map((item) => ({ value: item.id, label: item.displayName }))}
            value={form.partyId}
            onChange={(value) => change({ partyId: value })}
            nothingFoundMessage="No hay terceros confirmados."
            searchable
            required
          />
          <Textarea
            label="Descripción del servicio"
            value={form.description}
            onChange={(event) => change({ description: event.currentTarget.value })}
            autosize
            minRows={2}
            required
          />
          <TextInput
            label="Domicilio del servicio"
            value={form.serviceAddress}
            onChange={(event) => change({ serviceAddress: event.currentTarget.value })}
          />
          <TextInput
            label="Contacto en sitio"
            value={form.siteContact}
            onChange={(event) => change({ siteContact: event.currentTarget.value })}
          />
          <TextInput
            label="Fecha programada"
            type="date"
            value={form.scheduledOn}
            onChange={(event) => change({ scheduledOn: event.currentTarget.value })}
          />
          <LinesEditor
            title="Partidas previstas"
            items={options.items}
            lines={form.lines}
            onChange={(lines) => change({ lines })}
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
          <Text>Días disponibles del cliente: {formatDecimal(record.availableDays)}</Text>
          <Text>Técnico: {record.technicianName ?? "Sin asignar"}</Text>
          <Text>Descripción: {record.description}</Text>
          <Text>Domicilio del servicio: {record.serviceAddress ?? "—"}</Text>
          <Text>Contacto en sitio: {record.siteContact ?? "—"}</Text>
          <Text>Fecha programada: {formatDate(record.scheduledOn)}</Text>
          {record.confirmedAt ? <Text>Confirmada: {formatDateTime(record.confirmedAt)}</Text> : null}
          <LinesTable title="Partidas previstas" lines={record.lines} />
        </StandardRecord>
      ) : null}
      {record && canReadReports && record.status !== "borrador" ? (
        <>
          <Text fw={600}>Reportes de campo</Text>
          <StandardTable
            rows={reports}
            rowKey={(item) => item.id}
            emptyLabel="La orden no tiene reportes."
            columns={[
              { key: "folio", header: "Folio", render: (item) => item.folio ?? "Sin folio" },
              {
                key: "occurred",
                header: "Fecha del hecho",
                render: (item) => formatDateTime(item.occurredAt),
              },
              { key: "author", header: "Técnico", render: (item) => item.authorName ?? "—" },
              { key: "result", header: "Resultado", render: (item) => labelOf(item.result) },
              { key: "status", header: "Estado", render: (item) => item.status },
              {
                key: "open",
                header: "Ficha",
                render: (item) => (
                  <Button
                    variant="subtle"
                    onClick={() => router.push(`/t/${tenantId}/field-service/reports/${item.id}`)}
                  >
                    Abrir
                  </Button>
                ),
              },
            ]}
          />
        </>
      ) : null}
      {voidOpen ? (
        <VoidDialog
          title="Anular orden"
          note="Una orden con reportes confirmados o movimientos de almacén vigentes no se anula."
          pending={pending}
          onClose={() => setVoidOpen(false)}
          onConfirm={(reason) => act("void", { reason })}
        />
      ) : null}
      {assignOpen && record ? (
        <AssignDialog
          tenantId={tenantId}
          currentId={record.technicianId}
          pending={pending}
          onClose={() => setAssignOpen(false)}
          onAssign={(body) => void send("PUT", `${base}/${orderId}/technician`, body)}
        />
      ) : null}
    </FieldServiceFrame>
  );
}

function AssignDialog({
  tenantId,
  currentId,
  pending,
  onClose,
  onAssign,
}: {
  tenantId: string;
  currentId: string | null;
  pending: boolean;
  onClose: () => void;
  onAssign: (body: { userId: string; reason: string | null }) => void;
}) {
  const [users, setUsers] = useState<UserOption[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const result = await requestAll<UserOption>(
        `/api/t/${tenantId}/users`,
        "No se pudieron leer las cuentas.",
      );
      if (result.ok) {
        setUsers(result.data.filter((item) => item.status === "activo" && item.id !== currentId));
      } else {
        setError(result.message);
      }
    })();
  }, [currentId, tenantId]);

  return (
    <RecordDialog
      opened
      onClose={onClose}
      title={currentId ? "Reasignar técnico" : "Asignar técnico"}
      actions={
        <>
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={pending}
            disabled={!userId || (currentId !== null && !reason.trim())}
            onClick={() => (userId ? onAssign({ userId, reason: reason.trim() || null }) : undefined)}
          >
            Asignar
          </Button>
        </>
      }
    >
      {currentId ? (
        <Text size="sm">
          El técnico anterior ya no podrá operar su borrador de reporte. Los reportes confirmados no
          cambian de autor.
        </Text>
      ) : null}
      <Select
        label="Técnico"
        placeholder="Cuentas activas"
        data={users.map((item) => ({ value: item.id, label: `${item.displayName} (${item.login})` }))}
        value={userId}
        onChange={setUserId}
        error={error}
        searchable
        required
      />
      <TextInput
        label={currentId ? "Motivo" : "Motivo (opcional)"}
        value={reason}
        onChange={(event) => setReason(event.currentTarget.value)}
        required={currentId !== null}
      />
    </RecordDialog>
  );
}
