import { AuditScreen } from "./audit-screen";

export const dynamic = "force-dynamic";

export default async function AuditPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <AuditScreen tenantId={tenantId} />;
}
