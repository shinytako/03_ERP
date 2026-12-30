"use client";

import {
  Button,
  Group,
  Menu,
  Modal,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { useState } from "react";

export function LoginForm({
  csrfToken,
  requestId,
  noncePresent,
}: {
  csrfToken: string;
  requestId: string;
  noncePresent: boolean;
}) {
  const [opened, setOpened] = useState(false);
  const [branch, setBranch] = useState<string | null>("matriz");

  return (
    <Stack p="lg" maw={480} gap="md">
      <Title order={1}>Inicio de sesión</Title>
      <Text>
        Token CSRF oculto: {csrfToken ? "presente" : "VACÍO"} · nonce:{" "}
        {noncePresent ? "presente" : "VACÍO"}
      </Text>
      <Text size="sm">request_id: {requestId || "VACÍO"}</Text>
      <form>
        <input type="hidden" name="csrf" value={csrfToken} />
        <Stack gap="sm">
          <TextInput label="RFC" name="rfc" defaultValue="AAA010101AAA" />
          <TextInput label="Usuario" name="login" defaultValue="admin" />
          <TextInput
            label="Contraseña"
            name="password"
            type="password"
            defaultValue="xxxxxxxxxxxx"
          />
          <Select
            label="Sucursal"
            data={[
              { value: "matriz", label: "Matriz" },
              { value: "norte", label: "Norte" },
            ]}
            value={branch}
            onChange={setBranch}
          />
          <Group>
            <Button type="submit">Entrar</Button>
            <Button variant="default" onClick={() => setOpened(true)}>
              Abrir modal
            </Button>
            <Menu>
              <Menu.Target>
                <Button variant="light">Abrir menú</Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item>Cuenta</Menu.Item>
                <Menu.Item>Salir</Menu.Item>
              </Menu.Dropdown>
            </Menu>
            <Tooltip label="Ayuda de sucursal">
              <Button variant="subtle">Tooltip</Button>
            </Tooltip>
          </Group>
        </Stack>
      </form>
      <Modal opened={opened} onClose={() => setOpened(false)} title="Modal de prueba">
        El modal de Mantine debe abrir bajo CSP con nonce.
      </Modal>
    </Stack>
  );
}
