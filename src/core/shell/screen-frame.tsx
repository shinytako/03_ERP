"use client";

import { Group, Stack, Title } from "@mantine/core";
import type { ReactNode } from "react";
import { ErrorAlert } from "./error-alert";
import { useShell } from "./shell-context";

export function ScreenFrame({
  permission,
  title,
  actions,
  error,
  children,
}: {
  permission: string;
  title: string;
  actions?: ReactNode;
  error?: string | null;
  children: ReactNode;
}) {
  const { session } = useShell();
  if (!session.permissions.includes(permission)) {
    return <ErrorAlert message="No tienes permiso." />;
  }
  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Title order={1}>{title}</Title>
        {actions}
      </Group>
      {error ? <ErrorAlert message={error} /> : null}
      {children}
    </Stack>
  );
}
