"use client";

import { Box, Button } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";
import {
  EMPTY_PARTY_FORM,
  PartyFields,
  genericRfcForOrigin,
  partyPayload,
  type PartyFormState,
} from "./party-fields";

type PartyItem = {
  id: string;
  displayName: string;
  personType: string;
  origin: string;
  rfc: string;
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

function cell(value: string | null | undefined): string {
  return value ?? "";
}

export function PartiesScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const [items, setItems] = useState<PartyItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [form, setForm] = useState<PartyFormState>(EMPTY_PARTY_FORM);
  const [emptyRfcOpen, setEmptyRfcOpen] = useState(false);
  const [pending, setPending] = useState(false);

  const mutationHeaders = {
    "Content-Type": "application/json",
    "X-CSRF-Token": session.csrfToken,
  };

  const load = useCallback(async () => {
    const response = await fetch(`/api/t/${tenantId}/parties?limit=100`);
    const payload = (await response.json()) as {
      items?: PartyItem[];
      error?: { message?: string; request_id?: string };
    };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudieron leer los terceros."));
      return;
    }
    setError(null);
    setItems(payload.items ?? []);
  }, [tenantId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function saveParty(genericOrigin?: "nacional" | "extranjero") {
    setPending(true);
    setError(null);
    const response = await fetch(`/api/t/${tenantId}/parties`, {
      method: "POST",
      headers: mutationHeaders,
      body: JSON.stringify(partyPayload(form, genericOrigin)),
    });
    const payload = (await response.json()) as PartyItem & {
      error?: { message?: string; request_id?: string };
    };
    setPending(false);
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo guardar el tercero."));
      return;
    }
    setOpened(false);
    setEmptyRfcOpen(false);
    setForm(EMPTY_PARTY_FORM);
    await load();
    router.push(`/t/${tenantId}/parties/${payload.id}`);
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

  const canDraft = session.permissions.includes("partners.parties.draft");
  const canImport = session.permissions.includes("partners.parties.import");
  const moduleActive = session.modules.some(
    (module) => module.moduleKey === "partners" && module.status === "activo",
  );

  if (!moduleActive) {
    return (
      <ScreenFrame permission="partners.parties.read" title="Terceros" error="Ese módulo no está activo.">
        {null}
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame
      permission="partners.parties.read"
      title="Terceros"
      error={error}
      actions={
        <>
          {canImport ? (
            <Button variant="default" onClick={() => router.push(`/t/${tenantId}/parties/import`)}>
              Importar
            </Button>
          ) : null}
          {canDraft ? (
            <Button
              onClick={() => {
                setForm(EMPTY_PARTY_FORM);
                setOpened(true);
              }}
            >
              Nuevo tercero
            </Button>
          ) : null}
        </>
      }
    >
      <Box style={{ overflowX: "auto" }}>
        <StandardTable
          rows={items}
          rowKey={(item) => item.id}
          emptyLabel="No hay terceros."
          columns={[
            { key: "rfc", header: "RFC", render: (item) => item.rfc },
            { key: "name", header: "Nombre", render: (item) => item.displayName },
            {
              key: "origin",
              header: "Tipo",
              render: (item) => (item.origin === "extranjero" ? "Extranjero" : "Nacional"),
            },
            {
              key: "type",
              header: "Tipo de persona",
              render: (item) => (item.personType === "fisica" ? "Física" : "Moral"),
            },
            { key: "street", header: "Calle", render: (item) => cell(item.street) },
            { key: "exterior", header: "Número exterior", render: (item) => cell(item.exteriorNumber) },
            { key: "interior", header: "Número interior", render: (item) => cell(item.interiorNumber) },
            { key: "neighborhood", header: "Colonia", render: (item) => cell(item.neighborhood) },
            { key: "municipality", header: "Municipio", render: (item) => cell(item.municipality) },
            { key: "state", header: "Estado", render: (item) => cell(item.state) },
            { key: "country", header: "País", render: (item) => cell(item.country) },
            { key: "postal", header: "CP", render: (item) => cell(item.postalCode) },
            { key: "email", header: "Email", render: (item) => cell(item.email) },
            { key: "phone", header: "Teléfono", render: (item) => cell(item.phone) },
            { key: "whatsapp", header: "WhatsApp", render: (item) => cell(item.whatsapp) },
            { key: "status", header: "Estado del registro", render: (item) => item.status },
            {
              key: "open",
              header: "Ficha",
              render: (item) => (
                <Button variant="subtle" onClick={() => router.push(`/t/${tenantId}/parties/${item.id}`)}>
                  Abrir
                </Button>
              ),
            },
          ]}
        />
      </Box>
      <RecordDialog
        opened={opened}
        onClose={() => setOpened(false)}
        title="Nuevo tercero"
        size="lg"
        actions={
          <>
            <Button variant="default" onClick={() => setOpened(false)}>
              Cancelar
            </Button>
            <Button loading={pending} onClick={startSave}>
              Guardar
            </Button>
          </>
        }
      >
        <PartyFields form={form} onChange={setForm} />
      </RecordDialog>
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
    </ScreenFrame>
  );
}
