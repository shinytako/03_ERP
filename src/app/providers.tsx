"use client";

import { MantineProvider } from "@mantine/core";
import { setNonce } from "get-nonce";
import { useEffect, type ReactNode } from "react";
import { appTheme } from "@/core/shell/theme";

export function Providers({
  nonce,
  children,
}: {
  nonce: string;
  children: ReactNode;
}) {
  setNonce(nonce);
  useEffect(() => {
    setNonce(nonce);
  }, [nonce]);

  return (
    <MantineProvider theme={appTheme} getStyleNonce={() => nonce} defaultColorScheme="light">
      {children}
    </MantineProvider>
  );
}
