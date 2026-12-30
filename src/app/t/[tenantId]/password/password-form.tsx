"use client";

import { Button, Group, Paper, PasswordInput, Stack, Title } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { trackingMessage } from "@/core/shell/errors";

export function PasswordForm({
  tenantId,
  csrfToken,
}: {
  tenantId: string;
  csrfToken: string;
}) {
  const [token] = useState(csrfToken);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/t/${tenantId}/password/change`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": token,
        },
        body: JSON.stringify({ current, next, confirm }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        csrfToken?: string;
        error?: { message?: string; request_id?: string };
      };
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo cambiar la contraseña."));
        return;
      }
      router.push(`/t/${tenantId}`);
    } catch {
      setError("No se pudo cambiar la contraseña.");
    } finally {
      setPending(false);
    }
  }

  async function logout() {
    await fetch("/api/logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": token,
      },
      body: "{}",
    });
    router.push("/login");
  }

  return (
    <Stack align="center" justify="center" mih="100vh" p="md">
      <Paper withBorder p="lg" w="100%" maw={420}>
        <form onSubmit={onSubmit}>
          <Stack>
            <Title order={1}>Cambiar contraseña</Title>
            {error ? <ErrorAlert message={error} /> : null}
            <PasswordInput
              label="Contraseña actual"
              value={current}
              onChange={(event) => setCurrent(event.currentTarget.value)}
              required
            />
            <PasswordInput
              label="Contraseña nueva"
              value={next}
              onChange={(event) => setNext(event.currentTarget.value)}
              required
            />
            <PasswordInput
              label="Confirmación"
              value={confirm}
              onChange={(event) => setConfirm(event.currentTarget.value)}
              required
            />
            <Group>
              <Button type="submit" loading={pending}>
                Guardar
              </Button>
              <Button variant="default" onClick={() => void logout()}>
                Cerrar sesión
              </Button>
            </Group>
          </Stack>
        </form>
      </Paper>
    </Stack>
  );
}
