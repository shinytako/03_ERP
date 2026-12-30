"use client";

import { Button, Group } from "@mantine/core";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";

export const INVENTORY_SCREENS = [
  { path: "movements", label: "Movimientos", permission: "inventory.movements.read" },
  { path: "kardex", label: "Kardex", permission: "inventory.kardex.read" },
  { path: "warehouses", label: "Almacenes", permission: "inventory.warehouses.read" },
  { path: "reasons", label: "Razones", permission: "inventory.reasons.read" },
] as const;

export function InventoryFrame({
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
    (module) => module.moduleKey === "inventory" && module.status === "activo",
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
        {INVENTORY_SCREENS.filter((screen) => session.permissions.includes(screen.permission)).map(
          (screen) => {
            const href = `/t/${tenantId}/inventory/${screen.path}`;
            const current = pathname.startsWith(href);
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
