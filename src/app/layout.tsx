import "@mantine/core/styles.css";
import { ColorSchemeScript } from "@mantine/core";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { Providers } from "./providers";

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const headerStore = await headers();
  const nonce = headerStore.get("x-nonce") ?? "";

  return (
    <html lang="es-MX" data-mantine-color-scheme="light">
      <head>
        <ColorSchemeScript nonce={nonce} defaultColorScheme="light" />
      </head>
      <body>
        <Providers nonce={nonce}>{children}</Providers>
      </body>
    </html>
  );
}
