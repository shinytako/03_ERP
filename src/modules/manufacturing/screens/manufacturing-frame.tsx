"use client";

import { Button, Group } from "@mantine/core";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { MANUFACTURING_MODULE_KEY } from "../manifest";

export const MANUFACTURING_SCREENS = [
  { path: "orders", label: "Órdenes", permission: "manufacturing.orders.read" },
  { path: "reconciliation", label: "Conciliación", permission: "manufacturing.reconciliation.read" },
] as const;

export function ManufacturingFrame({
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
  const { session, tenantId } = useShell();
  const pathname = usePathname();
  const moduleActive = session.modules.some(
    (module) => module.moduleKey === MANUFACTURING_MODULE_KEY && module.status === "activo",
  );
  if (!moduleActive) {
    return (
      <ScreenFrame permission={permission} title={title} error="Ese módulo no está activo.">
        {null}
      </ScreenFrame>
    );
  }
  return (
    <ScreenFrame permission={permission} title={title} error={error} actions={actions}>
      <Group gap="xs">
        {MANUFACTURING_SCREENS.filter((screen) => session.permissions.includes(screen.permission)).map(
          (screen) => {
            const href = `/t/${tenantId}/manufacturing/${screen.path}`;
            const current = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Button
                key={screen.path}
                component={Link}
                href={href}
                size="xs"
                variant={current ? "light" : "default"}
                aria-current={current ? "page" : undefined}
              >
                {screen.label}
              </Button>
            );
          },
        )}
      </Group>
      {children}
    </ScreenFrame>
  );
}
