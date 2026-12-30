"use client";

import { Alert, Button, Text, Textarea, TextInput } from "@mantine/core";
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
  settings: {
    currencyCode: string;
    exchangeRate: string;
    locale: string;
    timezone: string;
    costingPolicy: string | null;
  };
  error?: { message?: string; request_id?: string };
};

export function CompanyScreen({ tenantId }: { tenantId: string }) {
  const { session } = useShell();
  const [company, setCompany] = useState<CompanyPayload | null>(null);
  const [legalName, setLegalName] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [address, setAddress] = useState("");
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
      setLegalName(payload.legalName);
      setTradeName(payload.tradeName ?? "");
      setAddress(payload.address ?? "");
    })();
  }, [tenantId]);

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
          legalName,
          tradeName: tradeName.trim() ? tradeName : null,
          address: address.trim() ? address : null,
        }),
      });
      const payload = (await response.json()) as CompanyPayload;
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo guardar la empresa."));
        return;
      }
      setCompany(payload);
      setSaved(true);
    } catch {
      setError("No se pudo guardar la empresa.");
    } finally {
      setPending(false);
    }
  }

  return (
    <ScreenFrame permission="core.company.configure" title="Empresa" error={error}>
      {!company && !error ? <Text>Cargando empresa…</Text> : null}
      {company ? (
        <StandardRecord
          actions={
            <Button loading={pending} onClick={() => void save()}>
              Guardar
            </Button>
          }
        >
          {saved ? <Alert color="green">Los datos de la empresa quedaron guardados.</Alert> : null}
          <TextInput label="RFC" value={company.rfc} readOnly />
          <TextInput
            label="Razón social"
            value={legalName}
            onChange={(event) => setLegalName(event.currentTarget.value)}
            required
          />
          <TextInput
            label="Nombre comercial"
            value={tradeName}
            onChange={(event) => setTradeName(event.currentTarget.value)}
          />
          <Textarea
            label="Domicilio"
            value={address}
            onChange={(event) => setAddress(event.currentTarget.value)}
            minRows={3}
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
