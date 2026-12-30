"use client";

import { Stack, Text } from "@mantine/core";
import { ScreenFrame } from "@/core/shell/screen-frame";
import { useShell } from "@/core/shell/shell-context";

export function ShellHome() {
  const { session } = useShell();
  const activeBranch = session.branches.find((branch) => branch.id === session.branchId);

  return (
    <ScreenFrame permission="core.session.use" title="Inicio">
      <Stack>
        <Text>Hola, {session.user.displayName}.</Text>
        <Text>Empresa: {session.tenant.legalName}</Text>
        <Text>
          Sucursal activa: {activeBranch ? `${activeBranch.code} · ${activeBranch.name}` : "Sin sucursal"}
        </Text>
        <Text>
          Módulos activos:{" "}
          {session.modules
            .filter((module) => module.status === "activo")
            .map((module) => module.moduleKey)
            .join(", ")}
        </Text>
        <Text size="sm">Usa la navegación para abrir las pantallas de tu empresa.</Text>
      </Stack>
    </ScreenFrame>
  );
}
