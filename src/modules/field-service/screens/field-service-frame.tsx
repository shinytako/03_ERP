"use client";

import { Button, Group } from "@mantine/core";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";
import { FIELD_SERVICE_MODULE_KEY } from "../manifest";

export const ORDER_READ = ["field_service.orders.read_all", "field_service.orders.read"] as const;

/** Basta uno de los permisos de cada pantalla. */
export const FIELD_SERVICE_SCREENS: Array<{
  path: string;
  label: string;
  permissions: readonly string[];
}> = [
  { path: "orders", label: "Órdenes", permissions: ORDER_READ },
  { path: "days", label: "Días disponibles", permissions: ["field_service.days.read"] },
  {
    path: "reconciliation",
    label: "Conciliación",
    permissions: ["field_service.reconciliation.read"],
  },
];

export function FieldServiceFrame({
  permissions,
  title,
  actions,
  error,
  children,
}: {
  permissions: readonly string[];
  title: string;
  actions?: ReactNode;
  error?: string | null;
  children: ReactNode;
}) {
  const { session, tenantId } = useShell();
  const pathname = usePathname();
  const held = (list: readonly string[]) => list.find((item) => session.permissions.includes(item));
  const permission = held(permissions) ?? permissions[0] ?? "";
  const moduleActive = session.modules.some(
    (module) => module.moduleKey === FIELD_SERVICE_MODULE_KEY && module.status === "activo",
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
        {FIELD_SERVICE_SCREENS.filter((screen) => held(screen.permissions)).map((screen) => {
          const href = `/t/${tenantId}/field-service/${screen.path}`;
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
        })}
      </Group>
      {children}
    </ScreenFrame>
  );
}
