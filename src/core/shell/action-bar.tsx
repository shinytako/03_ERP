"use client";

import { Group } from "@mantine/core";
import type { ReactNode } from "react";

export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <Group justify="flex-end" gap="sm">
      {children}
    </Group>
  );
}
