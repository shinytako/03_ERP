import { ReconciliationScreen } from "@/modules/field-service/screens/reconciliation-screen";

export const dynamic = "force-dynamic";

export default async function ReconciliationPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <ReconciliationScreen tenantId={tenantId} />;
}
