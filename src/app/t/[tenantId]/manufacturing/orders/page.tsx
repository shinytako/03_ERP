import { OrdersScreen } from "@/modules/manufacturing/screens/orders-screen";

export const dynamic = "force-dynamic";

export default async function ManufacturingOrdersPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <OrdersScreen tenantId={tenantId} />;
}
