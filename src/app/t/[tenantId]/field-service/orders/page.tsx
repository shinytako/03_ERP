import { OrdersScreen } from "@/modules/field-service/screens/orders-screen";

export const dynamic = "force-dynamic";

export default async function OrdersPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <OrdersScreen tenantId={tenantId} />;
}
