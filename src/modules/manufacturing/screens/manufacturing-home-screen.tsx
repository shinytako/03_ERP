"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { useShell } from "@/core/shell/shell-context";
import { MANUFACTURING_SCREENS } from "./manufacturing-frame";

/** Lleva a la primera pantalla del módulo que la cuenta puede consultar. */
export function ManufacturingHomeScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const first = MANUFACTURING_SCREENS.find((screen) => session.permissions.includes(screen.permission));
  const target = first ? `/t/${tenantId}/manufacturing/${first.path}` : null;

  useEffect(() => {
    if (target) {
      router.replace(target);
    }
  }, [router, target]);

  return target ? null : <ErrorAlert message="No tienes permiso." />;
}
