"use client";

import { Button, Select, TextInput } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { RecordDialog } from "@/core/shell/standard-record";
import { StandardTable } from "@/core/shell/standard-table";

type PartyItem = {
  id: string;
  displayName: string;
  personType: string;
  rfc: string;
  genericRfc: boolean;
  status: string;
};

export function PartiesScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const [items, setItems] = useState<PartyItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [personType, setPersonType] = useState<string | null>("moral");
  const [rfc, setRfc] = useState("");
  const [emptyRfcOpen, setEmptyRfcOpen] = useState(false);
  const [originOpen, setOriginOpen] = useState(false);
  const [pending, setPending] = useState(false);

  const mutationHeaders = {
    "Content-Type": "application/json",
    "X-CSRF-Token": session.csrfToken,
  };

  const load = useCallback(async () => {
    const response = await fetch(`/api/t/${tenantId}/parties`);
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
      body: JSON.stringify({
        displayName,
        personType,
        rfc: rfc.trim() ? rfc : null,
        genericOrigin: genericOrigin ?? null,
      }),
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
    setOriginOpen(false);
    setDisplayName("");
    setRfc("");
    await load();
    router.push(`/t/${tenantId}/parties/${payload.id}`);
  }

  function startSave() {
    if (!rfc.trim()) {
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
    return <ScreenFrame permission="partners.parties.read" title="Terceros" error="Ese módulo no está activo.">{null}</ScreenFrame>;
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
          {canDraft ? <Button onClick={() => setOpened(true)}>Nuevo tercero</Button> : null}
        </>
      }
    >
      <StandardTable
        rows={items}
        rowKey={(item) => item.id}
        emptyLabel="No hay terceros."
        columns={[
          { key: "name", header: "Nombre o razón social", render: (item) => item.displayName },
          {
            key: "type",
            header: "Tipo de persona",
            render: (item) => (item.personType === "fisica" ? "Física" : "Moral"),
          },
          { key: "rfc", header: "RFC", render: (item) => item.rfc },
          {
            key: "generic",
            header: "RFC genérico",
            render: (item) => (item.genericRfc ? "Sí" : "No"),
          },
          { key: "status", header: "Estado", render: (item) => item.status },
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
      <RecordDialog
        opened={opened}
        onClose={() => setOpened(false)}
        title="Nuevo tercero"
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
        <TextInput
          label="Nombre o razón social"
          value={displayName}
          onChange={(event) => setDisplayName(event.currentTarget.value)}
        />
        <Select
          label="Tipo de persona"
          data={[
            { value: "fisica", label: "Física" },
            { value: "moral", label: "Moral" },
          ]}
          value={personType}
          onChange={setPersonType}
          allowDeselect={false}
        />
        <TextInput label="RFC" value={rfc} onChange={(event) => setRfc(event.currentTarget.value)} />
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
            <Button loading={pending} onClick={() => void saveParty("nacional")}>
              Nacional
            </Button>
            <Button loading={pending} onClick={() => void saveParty("extranjero")}>
              Extranjero
            </Button>
          </>
        }
      >
        ¿El tercero es nacional o extranjero?
      </RecordDialog>
    </ScreenFrame>
  );
}
