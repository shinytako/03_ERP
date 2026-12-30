"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { useShell } from "@/core/shell/shell-context";
import { REPAIRS_SCREENS } from "./repairs-frame";

/** Lleva a la primera pantalla del módulo que la cuenta puede consultar. */
export function RepairsHomeScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const first = REPAIRS_SCREENS.find((screen) => session.permissions.includes(screen.permission));
  const target = first ? `/t/${tenantId}/repairs/${first.path}` : null;

  useEffect(() => {
    if (target) {
      router.replace(target);
    }
  }, [router, target]);

  return target ? null : <ErrorAlert message="No tienes permiso." />;
}
