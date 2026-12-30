"use client";

import { Alert, Button, Text, TextInput } from "@mantine/core";
import { useEffect, useState } from "react";
import { trackingMessage } from "@/core/shell/errors";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { StandardRecord } from "@/core/shell/standard-record";

type CompanyPayload = {
  rfc: string;
  legalName: string;
  tradeName: string | null;
  address: string | null;
  street: string | null;
  exteriorNumber: string | null;
  interiorNumber: string | null;
  neighborhood: string | null;
  municipality: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
  settings: {
    currencyCode: string;
    exchangeRate: string;
    locale: string;
    timezone: string;
    costingPolicy: string | null;
  };
  error?: { message?: string; request_id?: string };
};

type CompanyForm = {
  legalName: string;
  street: string;
  exteriorNumber: string;
  interiorNumber: string;
  neighborhood: string;
  municipality: string;
  state: string;
  country: string;
  postalCode: string;
};

function formFromCompany(payload: CompanyPayload): CompanyForm {
  return {
    legalName: payload.legalName,
    street: payload.street ?? "",
    exteriorNumber: payload.exteriorNumber ?? "",
    interiorNumber: payload.interiorNumber ?? "",
    neighborhood: payload.neighborhood ?? "",
    municipality: payload.municipality ?? "",
    state: payload.state ?? "",
    country: payload.country ?? "",
    postalCode: payload.postalCode ?? "",
  };
}

export function CompanyScreen({ tenantId }: { tenantId: string }) {
  const { session, reload } = useShell();
  const [company, setCompany] = useState<CompanyPayload | null>(null);
  const [form, setForm] = useState<CompanyForm>({
    legalName: "",
    street: "",
    exteriorNumber: "",
    interiorNumber: "",
    neighborhood: "",
    municipality: "",
    state: "",
    country: "",
    postalCode: "",
  });
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void (async () => {
      const response = await fetch(`/api/t/${tenantId}/company`);
      const payload = (await response.json()) as CompanyPayload;
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo leer la empresa."));
        return;
      }
      setCompany(payload);
      setForm(formFromCompany(payload));
    })();
  }, [tenantId]);

  function updateField<K extends keyof CompanyForm>(key: K, value: CompanyForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function startEdit() {
    setEditing(true);
    setSaved(false);
    setError(null);
  }

  async function save() {
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch(`/api/t/${tenantId}/company`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": session.csrfToken,
        },
        body: JSON.stringify({
          legalName: form.legalName,
          street: form.street.trim() ? form.street : null,
          exteriorNumber: form.exteriorNumber.trim() ? form.exteriorNumber : null,
          interiorNumber: form.interiorNumber.trim() ? form.interiorNumber : null,
          neighborhood: form.neighborhood.trim() ? form.neighborhood : null,
          municipality: form.municipality.trim() ? form.municipality : null,
          state: form.state.trim() ? form.state : null,
          country: form.country.trim() ? form.country : null,
          postalCode: form.postalCode.trim() ? form.postalCode : null,
        }),
      });
      const payload = (await response.json()) as CompanyPayload;
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo guardar la empresa."));
        return;
      }
      setCompany(payload);
      setForm(formFromCompany(payload));
      setEditing(false);
      setSaved(true);
      await reload();
    } catch {
      setError("No se pudo guardar la empresa.");
    } finally {
      setPending(false);
    }
  }

  const locked = !editing;

  return (
    <ScreenFrame permission="core.company.configure" title="Empresa" error={error}>
      {!company && !error ? <Text>Cargando empresa…</Text> : null}
      {company ? (
        <StandardRecord
          actions={
            <>
              <Button variant="default" disabled={editing || pending} onClick={startEdit}>
                Cambios
              </Button>
              <Button loading={pending} disabled={!editing} onClick={() => void save()}>
                Guardar
              </Button>
            </>
          }
        >
          {saved ? <Alert color="green">Los datos de la empresa quedaron guardados.</Alert> : null}
          <TextInput label="RFC" value={company.rfc} readOnly />
          <TextInput
            label="Razón social"
            value={form.legalName}
            onChange={(event) => updateField("legalName", event.currentTarget.value)}
            required
            readOnly={locked}
          />
          <TextInput
            label="Calle"
            value={form.street}
            onChange={(event) => updateField("street", event.currentTarget.value)}
            readOnly={locked}
          />
          <TextInput
            label="No. Exterior"
            value={form.exteriorNumber}
            onChange={(event) => updateField("exteriorNumber", event.currentTarget.value)}
            readOnly={locked}
          />
          <TextInput
            label="No. Interior"
            value={form.interiorNumber}
            onChange={(event) => updateField("interiorNumber", event.currentTarget.value)}
            readOnly={locked}
          />
          <TextInput
            label="Colonia"
            value={form.neighborhood}
            onChange={(event) => updateField("neighborhood", event.currentTarget.value)}
            readOnly={locked}
          />
          <TextInput
            label="Municipio"
            value={form.municipality}
            onChange={(event) => updateField("municipality", event.currentTarget.value)}
            readOnly={locked}
          />
          <TextInput
            label="Estado"
            value={form.state}
            onChange={(event) => updateField("state", event.currentTarget.value)}
            readOnly={locked}
          />
          <TextInput
            label="País"
            value={form.country}
            onChange={(event) => updateField("country", event.currentTarget.value)}
            readOnly={locked}
          />
          <TextInput
            label="Código Postal"
            value={form.postalCode}
            onChange={(event) => updateField("postalCode", event.currentTarget.value)}
            readOnly={locked}
          />
          <Text size="sm">
            Moneda {company.settings.currencyCode} · Tipo de cambio {company.settings.exchangeRate} ·{" "}
            {company.settings.locale} · {company.settings.timezone}
          </Text>
        </StandardRecord>
      ) : null}
    </ScreenFrame>
  );
}
