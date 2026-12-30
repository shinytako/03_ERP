"use client";

import { Modal, Paper, Stack, type MantineSize } from "@mantine/core";
import type { ReactNode } from "react";
import { ActionBar } from "./action-bar";

export function StandardRecord({
  children,
  actions,
  framed = true,
}: {
  children: ReactNode;
  actions?: ReactNode;
  framed?: boolean;
}) {
  const body = (
    <Stack>
      {children}
      {actions ? <ActionBar>{actions}</ActionBar> : null}
    </Stack>
  );
  if (!framed) {
    return body;
  }
  return (
    <Paper withBorder p="md">
      {body}
    </Paper>
  );
}

export function RecordDialog({
  opened,
  onClose,
  title,
  children,
  actions,
  size,
}: {
  opened: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  actions: ReactNode;
  size?: MantineSize | (string & {}) | number;
}) {
  return (
    <Modal opened={opened} onClose={onClose} title={title} size={size}>
      <StandardRecord framed={false} actions={actions}>
        {children}
      </StandardRecord>
    </Modal>
  );
}
