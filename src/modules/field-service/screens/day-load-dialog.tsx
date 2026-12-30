"use client";

import { Button, Select, Text, TextInput } from "@mantine/core";
import { useEffect, useState } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import type { DayLoadRecord } from "../services/day-loads";
import { branchText, partyText, requestAll, sendJson, todayInput, type PartyOption } from "./client";

/** Alta o edición de un borrador de carga. Guardarlo no da días: falta confirmarlo. */
export function DayLoadDialog({
  tenantId,
  party,
  load,
  onClose,
  onSaved,
}: {
  tenantId: string;
  /** Tercero fijo; sin él, se elige de Terceros. */
  party?: { id: string; name: string | null };
  load?: DayLoadRecord;
  onClose: () => void;
  onSaved: (load: DayLoadRecord) => void;
}) {
  const { session } = useShell();
  const [parties, setParties] = useState<PartyOption[]>([]);
  const [partyId, setPartyId] = useState<string | null>(party?.id ?? null);
  const [days, setDays] = useState(load?.days ?? "");
  const [expiresOn, setExpiresOn] = useState(load?.expiresOn ?? "");
  const [reference, setReference] = useState(load?.reference ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const chooseParty = party === undefined;

  useEffect(() => {
    if (!chooseParty) {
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
  }, [chooseParty, tenantId]);

  async function save() {
    setPending(true);
    setError(null);
    const base = `/api/t/${tenantId}/field-service/day-loads`;
    const result = await sendJson<DayLoadRecord>(
      session,
      load ? "PATCH" : "POST",
      load ? `${base}/${load.id}` : base,
      { partyId, days: days.trim(), expiresOn, reference: reference.trim() || null },
      "No se pudo guardar la carga.",
    );
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onSaved(result.data);
  }

  return (
    <RecordDialog
      opened
      onClose={onClose}
      title={load ? "Editar carga de días" : "Nueva carga de días"}
      actions={
        <>
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={pending}
            disabled={!partyId || !days.trim() || !expiresOn}
            onClick={() => void save()}
          >
            Guardar borrador
          </Button>
        </>
      }
    >
      {error ? <ErrorAlert message={error} /> : null}
      <Text size="sm">
        Folio en la sucursal: {branchText(session, load?.branchId ?? session.branchId)}. Los días
        valen en toda la empresa.
      </Text>
      {party ? (
        <Text>Cliente: {partyText(party.name)}</Text>
      ) : (
        <Select
          label="Cliente"
          data={parties.map((item) => ({ value: item.id, label: item.displayName }))}
          value={partyId}
          onChange={setPartyId}
          nothingFoundMessage="No hay terceros confirmados."
          searchable
          required
        />
      )}
      <TextInput
        label="Días comprados"
        inputMode="numeric"
        value={days}
        onChange={(event) => setDays(event.currentTarget.value)}
        required
      />
      <TextInput
        label="Vencimiento"
        description="Último día en que se pueden usar, inclusive."
        type="date"
        min={todayInput()}
        value={expiresOn}
        onChange={(event) => setExpiresOn(event.currentTarget.value)}
        required
      />
      <TextInput
        label="Referencia"
        value={reference}
        onChange={(event) => setReference(event.currentTarget.value)}
      />
    </RecordDialog>
  );
}
