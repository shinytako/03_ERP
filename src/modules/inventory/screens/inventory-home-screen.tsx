"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { useShell } from "@/core/shell/shell-context";
import { INVENTORY_SCREENS } from "./inventory-frame";

/** Lleva a la primera pantalla de Almacén que la cuenta puede leer. */
export function InventoryHomeScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const first = INVENTORY_SCREENS.find((screen) => session.permissions.includes(screen.permission));
  const target = first ? `/t/${tenantId}/inventory/${first.path}` : null;

  useEffect(() => {
    if (target) {
      router.replace(target);
    }
  }, [router, target]);

  return target ? null : <ErrorAlert message="No tienes permiso." />;
}
