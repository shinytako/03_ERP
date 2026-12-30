"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { ShellSession } from "./session";

export type ShellContextValue = {
  tenantId: string;
  session: ShellSession;
  reload: () => Promise<void>;
};

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellContextProvider({
  value,
  children,
}: {
  value: ShellContextValue;
  children: ReactNode;
}) {
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const value = useContext(ShellContext);
  if (!value) {
    throw new Error("La pantalla requiere el shell de la empresa.");
  }
  return value;
}
