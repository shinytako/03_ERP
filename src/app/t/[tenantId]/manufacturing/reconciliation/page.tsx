import { ReconciliationScreen } from "@/modules/manufacturing/screens/reconciliation-screen";

export const dynamic = "force-dynamic";

export default async function ManufacturingReconciliationPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <ReconciliationScreen tenantId={tenantId} />;
}
