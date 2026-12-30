"use client";

import { Button, Paper, PasswordInput, Stack, Text, TextInput, Title, Tooltip } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { trackingMessage } from "@/core/shell/errors";

export function LoginForm({ csrf }: { csrf: string }) {
  const [rfc, setRfc] = useState("");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rfc, login, password, csrf }),
      });
      const payload = (await response.json()) as {
        tenantId?: string;
        mustChangePassword?: boolean;
        error?: { message?: string; request_id?: string };
      };
      if (!response.ok || !payload.tenantId) {
        setError(trackingMessage(payload, "No se pudo iniciar sesión."));
        return;
      }
      if (payload.mustChangePassword) {
        router.push(`/t/${payload.tenantId}/password`);
        return;
      }
      router.push(`/t/${payload.tenantId}`);
    } catch {
      setError("No se pudo iniciar sesión.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Stack align="center" justify="center" mih="100vh" p="md">
      <Paper withBorder p="lg" w="100%" maw={420}>
        <form onSubmit={onSubmit}>
          <Stack>
            <Title order={1}>Entrar</Title>
            <Text>Usa el RFC de tu empresa, tu usuario y tu contraseña.</Text>
            {error ? <ErrorAlert message={error} /> : null}
            <input type="hidden" name="csrf" value={csrf} readOnly />
            <TextInput
              label="RFC de la empresa"
              value={rfc}
              onChange={(event) => setRfc(event.currentTarget.value)}
              required
            />
            <TextInput
              label="Usuario"
              value={login}
              onChange={(event) => setLogin(event.currentTarget.value)}
              required
            />
            <PasswordInput
              label="Contraseña"
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
              required
            />
            <Tooltip label="Entra con el RFC de tu empresa">
              <Button type="submit" loading={pending}>
                Entrar
              </Button>
            </Tooltip>
          </Stack>
        </form>
      </Paper>
    </Stack>
  );
}
