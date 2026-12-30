import type { ReactNode } from "react";
import { TenantShell } from "@/core/shell/tenant-shell";

export const dynamic = "force-dynamic";

export default async function TenantLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <TenantShell tenantId={tenantId}>{children}</TenantShell>;
}
