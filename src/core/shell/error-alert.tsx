"use client";

import { Alert, Stack, Text } from "@mantine/core";
import { splitTracking } from "./errors";

export function ErrorAlert({ message }: { message: string }) {
  const parsed = splitTracking(message);
  return (
    <Alert color="red" title="No se pudo completar la operación">
      <Stack gap={4}>
        <Text>{parsed.message}</Text>
        {parsed.requestId ? <Text size="sm">Código de rastreo: {parsed.requestId}</Text> : null}
      </Stack>
    </Alert>
  );
}
