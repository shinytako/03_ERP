"use client";

import { Button, Text, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog, StandardRecord } from "@/core/shell/standard-record";
import {
  EMPTY_PARTY_FORM,
  PartyFields,
  genericRfcForOrigin,
  partyFormFromRecord,
  partyPayload,
  type PartyFormState,
} from "./party-fields";

type PartyDetail = {
  id: string;
  displayName: string;
  personType: string;
  origin: string;
  rfc: string;
  rfcSource: string;
  genericRfc: boolean;
  status: string;
  street: string | null;
  exteriorNumber: string | null;
  interiorNumber: string | null;
  neighborhood: string | null;
  municipality: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
};

function newOperationId(): string {
  return crypto.randomUUID();
}

export function PartyRecordScreen({ tenantId, partyId }: { tenantId: string; partyId: string }) {
  const { session } = useShell();
  const [party, setParty] = useState<PartyDetail | null>(null);
  const [form, setForm] = useState<PartyFormState>(EMPTY_PARTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [emptyRfcOpen, setEmptyRfcOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);

  const mutationHeaders = {
    "Content-Type": "application/json",
    "X-CSRF-Token": session.csrfToken,
  };

  const load = useCallback(async () => {
    const response = await fetch(`/api/t/${tenantId}/parties/${partyId}`);
    const payload = (await response.json()) as PartyDetail & {
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo leer el tercero."));
      return;
    }
    setError(null);
    setParty(payload);
    setForm(partyFormFromRecord(payload));
  }, [partyId, tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function saveParty(genericOrigin?: "nacional" | "extranjero") {
    setPending(true);
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/parties/${partyId}`, {
      method: "PATCH",
      headers: mutationHeaders,
      body: JSON.stringify(partyPayload(form, genericOrigin)),
    });
    const payload = (await response.json()) as PartyDetail & {
      error?: { message?: string; request_id?: string };
    };
    setPending(false);
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo guardar el tercero."));
      return;
    }
    setEmptyRfcOpen(false);
    await load();
  }

  function startSave() {
    if (!form.origin) {
      setError("Indica si el tercero es nacional o extranjero.");
      return;
    }
    if (!form.rfc.trim()) {
      setEmptyRfcOpen(true);
      return;
    }
    void saveParty();
  }

  async function postAction(path: string, body: Record<string, unknown>) {
    setPending(true);
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/parties/${partyId}/${path}`, {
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

  const isDraft = party?.status === "borrador";
  const isConfirmed = party?.status === "confirmado";
  const canDraft = session.permissions.includes("partners.parties.draft");
  const canEdit = session.permissions.includes("partners.parties.edit");
  const canConfirm = session.permissions.includes("partners.parties.confirm");
  const canDiscard = session.permissions.includes("partners.parties.discard");
  const canVoid = session.permissions.includes("partners.parties.void");
  const canSave = (isDraft && canDraft) || (isConfirmed && canEdit);

  return (
    <ScreenFrame permission="partners.parties.read" title="Ficha de tercero" error={error}>
      {party ? (
        <StandardRecord
          actions={
            <>
              {canSave ? (
                <Button loading={pending} onClick={startSave}>
                  Guardar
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
          <PartyFields form={form} disabled={!canSave} onChange={setForm} />
          <Text>Estado: {party.status}</Text>
          {party.genericRfc ? <Text>RFC genérico</Text> : null}
        </StandardRecord>
      ) : null}
      <RecordDialog
        opened={emptyRfcOpen}
        onClose={() => setEmptyRfcOpen(false)}
        title="RFC vacío"
        actions={
          <>
            <Button variant="default" onClick={() => setEmptyRfcOpen(false)}>
              Cancelar
            </Button>
            <Button
              loading={pending}
              onClick={() =>
                void saveParty(form.origin === "extranjero" ? "extranjero" : "nacional")
              }
            >
              Confirmar RFC genérico
            </Button>
          </>
        }
      >
        El RFC no está lleno. Si confirmas, el sistema usará el RFC genérico{" "}
        {form.origin === "extranjero" ? "extranjero" : "nacional"} {genericRfcForOrigin(form.origin)}.
      </RecordDialog>
      <RecordDialog
        opened={voidOpen}
        onClose={() => setVoidOpen(false)}
        title="Anular tercero"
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
