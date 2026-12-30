"use client";

import { Button, Select, Text, TextInput } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog, StandardRecord } from "@/core/shell/standard-record";

type PartyDetail = {
  id: string;
  displayName: string;
  personType: string;
  rfc: string;
  rfcSource: string;
  genericRfc: boolean;
  status: string;
};

function newOperationId(): string {
  return crypto.randomUUID();
}

export function PartyRecordScreen({ tenantId, partyId }: { tenantId: string; partyId: string }) {
  const { session } = useShell();
  const [party, setParty] = useState<PartyDetail | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [personType, setPersonType] = useState<string | null>("moral");
  const [rfc, setRfc] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [emptyRfcOpen, setEmptyRfcOpen] = useState(false);
  const [originOpen, setOriginOpen] = useState(false);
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
    setDisplayName(payload.displayName);
    setPersonType(payload.personType);
    setRfc(payload.rfc);
  }, [partyId, tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function saveDraft(genericOrigin?: "nacional" | "extranjero") {
    setPending(true);
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/parties/${partyId}`, {
      method: "PATCH",
      headers: mutationHeaders,
      body: JSON.stringify({
        displayName,
        personType,
        rfc: rfc.trim() ? rfc : null,
        genericOrigin: genericOrigin ?? null,
      }),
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
    setOriginOpen(false);
    await load();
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

  return (
    <ScreenFrame permission="partners.parties.read" title="Ficha de tercero" error={error}>
      {party ? (
        <StandardRecord
          actions={
            <>
              {isDraft && canDraft ? (
                <Button
                  loading={pending}
                  onClick={() => {
                    if (!rfc.trim()) {
                      setEmptyRfcOpen(true);
                      return;
                    }
                    void saveDraft();
                  }}
                >
                  Guardar
                </Button>
              ) : null}
              {isConfirmed && canEdit && party.rfcSource === "capturado" ? (
                <Button
                  loading={pending}
                  onClick={() =>
                    void postAction("rfc", {
                      rfc,
                    })
                  }
                >
                  Corregir RFC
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
            label="Nombre o razón social"
            value={displayName}
            disabled={!isDraft}
            onChange={(event) => setDisplayName(event.currentTarget.value)}
          />
          <Select
            label="Tipo de persona"
            data={[
              { value: "fisica", label: "Física" },
              { value: "moral", label: "Moral" },
            ]}
            value={personType}
            disabled={!isDraft}
            onChange={setPersonType}
            allowDeselect={false}
          />
          <TextInput
            label="RFC"
            value={rfc}
            disabled={!isDraft && !(isConfirmed && canEdit && party.rfcSource === "capturado")}
            onChange={(event) => setRfc(event.currentTarget.value)}
          />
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
              onClick={() => {
                setEmptyRfcOpen(false);
                setOriginOpen(true);
              }}
            >
              Continuar
            </Button>
          </>
        }
      >
        El RFC no está lleno. Si continúas, el sistema ingresará el RFC genérico.
      </RecordDialog>
      <RecordDialog
        opened={originOpen}
        onClose={() => setOriginOpen(false)}
        title="Origen del tercero"
        actions={
          <>
            <Button variant="default" onClick={() => setOriginOpen(false)}>
              Cancelar
            </Button>
            <Button loading={pending} onClick={() => void saveDraft("nacional")}>
              Nacional
            </Button>
            <Button loading={pending} onClick={() => void saveDraft("extranjero")}>
              Extranjero
            </Button>
          </>
        }
      >
        ¿El tercero es nacional o extranjero?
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
