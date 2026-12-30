import { OrdersScreen } from "@/modules/repairs/screens/orders-screen";

export const dynamic = "force-dynamic";

export default async function RepairOrdersPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <OrdersScreen tenantId={tenantId} />;
}
