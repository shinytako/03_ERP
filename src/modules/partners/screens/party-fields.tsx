"use client";

import { Select, TextInput } from "@mantine/core";

export type PartyFormState = {
  rfc: string;
  displayName: string;
  origin: string | null;
  personType: string | null;
  street: string;
  exteriorNumber: string;
  interiorNumber: string;
  neighborhood: string;
  municipality: string;
  state: string;
  country: string;
  postalCode: string;
  email: string;
  phone: string;
  whatsapp: string;
};

export const EMPTY_PARTY_FORM: PartyFormState = {
  rfc: "",
  displayName: "",
  origin: null,
  personType: "moral",
  street: "",
  exteriorNumber: "",
  interiorNumber: "",
  neighborhood: "",
  municipality: "",
  state: "",
  country: "",
  postalCode: "",
  email: "",
  phone: "",
  whatsapp: "",
};

export function partyFormFromRecord(party: {
  rfc: string;
  displayName: string;
  origin: string;
  personType: string;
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
}): PartyFormState {
  return {
    rfc: party.rfc,
    displayName: party.displayName,
    origin: party.origin,
    personType: party.personType,
    street: party.street ?? "",
    exteriorNumber: party.exteriorNumber ?? "",
    interiorNumber: party.interiorNumber ?? "",
    neighborhood: party.neighborhood ?? "",
    municipality: party.municipality ?? "",
    state: party.state ?? "",
    country: party.country ?? "",
    postalCode: party.postalCode ?? "",
    email: party.email ?? "",
    phone: party.phone ?? "",
    whatsapp: party.whatsapp ?? "",
  };
}

export function partyPayload(form: PartyFormState, genericOrigin?: "nacional" | "extranjero") {
  return {
    rfc: form.rfc.trim() ? form.rfc : null,
    displayName: form.displayName,
    origin: form.origin,
    personType: form.personType,
    genericOrigin: genericOrigin ?? null,
    street: form.street.trim() ? form.street : null,
    exteriorNumber: form.exteriorNumber.trim() ? form.exteriorNumber : null,
    interiorNumber: form.interiorNumber.trim() ? form.interiorNumber : null,
    neighborhood: form.neighborhood.trim() ? form.neighborhood : null,
    municipality: form.municipality.trim() ? form.municipality : null,
    state: form.state.trim() ? form.state : null,
    country: form.country.trim() ? form.country : null,
    postalCode: form.postalCode.trim() ? form.postalCode : null,
    email: form.email.trim() ? form.email : null,
    phone: form.phone.trim() ? form.phone : null,
    whatsapp: form.whatsapp.trim() ? form.whatsapp : null,
  };
}

export function genericRfcForOrigin(origin: string | null): string {
  return origin === "extranjero" ? "XEXX010101000" : "XAXX010101000";
}

export function PartyFields({
  form,
  disabled,
  rfcDisabled,
  onChange,
}: {
  form: PartyFormState;
  disabled?: boolean;
  rfcDisabled?: boolean;
  onChange: (next: PartyFormState) => void;
}) {
  function update<K extends keyof PartyFormState>(key: K, value: PartyFormState[K]) {
    onChange({ ...form, [key]: value });
  }

  return (
    <>
      <TextInput
        label="RFC"
        value={form.rfc}
        disabled={rfcDisabled ?? disabled}
        onChange={(event) => update("rfc", event.currentTarget.value)}
      />
      <TextInput
        label="Nombre"
        value={form.displayName}
        disabled={disabled}
        onChange={(event) => update("displayName", event.currentTarget.value)}
      />
      <Select
        label="Tipo"
        data={[
          { value: "nacional", label: "Nacional" },
          { value: "extranjero", label: "Extranjero" },
        ]}
        value={form.origin}
        disabled={disabled}
        onChange={(value) => update("origin", value)}
        allowDeselect={false}
      />
      <Select
        label="Tipo de persona"
        data={[
          { value: "fisica", label: "Física" },
          { value: "moral", label: "Moral" },
        ]}
        value={form.personType}
        disabled={disabled}
        onChange={(value) => update("personType", value)}
        allowDeselect={false}
      />
      <TextInput
        label="Calle"
        value={form.street}
        disabled={disabled}
        onChange={(event) => update("street", event.currentTarget.value)}
      />
      <TextInput
        label="Número exterior"
        value={form.exteriorNumber}
        disabled={disabled}
        onChange={(event) => update("exteriorNumber", event.currentTarget.value)}
      />
      <TextInput
        label="Número interior"
        value={form.interiorNumber}
        disabled={disabled}
        onChange={(event) => update("interiorNumber", event.currentTarget.value)}
      />
      <TextInput
        label="Colonia"
        value={form.neighborhood}
        disabled={disabled}
        onChange={(event) => update("neighborhood", event.currentTarget.value)}
      />
      <TextInput
        label="Municipio"
        value={form.municipality}
        disabled={disabled}
        onChange={(event) => update("municipality", event.currentTarget.value)}
      />
      <TextInput
        label="Estado"
        value={form.state}
        disabled={disabled}
        onChange={(event) => update("state", event.currentTarget.value)}
      />
      <TextInput
        label="País"
        value={form.country}
        disabled={disabled}
        onChange={(event) => update("country", event.currentTarget.value)}
      />
      <TextInput
        label="CP"
        value={form.postalCode}
        disabled={disabled}
        onChange={(event) => update("postalCode", event.currentTarget.value)}
      />
      <TextInput
        label="Email"
        value={form.email}
        disabled={disabled}
        onChange={(event) => update("email", event.currentTarget.value)}
      />
      <TextInput
        label="Teléfono"
        value={form.phone}
        disabled={disabled}
        onChange={(event) => update("phone", event.currentTarget.value)}
      />
      <TextInput
        label="WhatsApp"
        value={form.whatsapp}
        disabled={disabled}
        onChange={(event) => update("whatsapp", event.currentTarget.value)}
      />
    </>
  );
}
