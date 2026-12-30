import { ReconciliationScreen } from "@/modules/repairs/screens/reconciliation-screen";

export const dynamic = "force-dynamic";

export default async function RepairReconciliationPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <ReconciliationScreen tenantId={tenantId} />;
}
