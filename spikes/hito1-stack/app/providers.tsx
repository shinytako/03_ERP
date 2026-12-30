"use client";

import { MantineProvider } from "@mantine/core";
import { setNonce } from "get-nonce";
import type { ReactNode } from "react";

export function Providers({
  nonce,
  children,
}: {
  nonce: string;
  children: ReactNode;
}) {
  setNonce(nonce);

  return (
    <MantineProvider getStyleNonce={() => nonce}>{children}</MantineProvider>
  );
}
