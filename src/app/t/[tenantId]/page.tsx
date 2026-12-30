import { ShellHome } from "./shell-home";

export const dynamic = "force-dynamic";

export default async function TenantHomePage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  await params;
  return <ShellHome />;
}
