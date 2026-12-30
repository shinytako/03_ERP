import { OrderRecordScreen } from "@/modules/repairs/screens/order-record-screen";

export const dynamic = "force-dynamic";

export default async function RepairOrderPage({
  params,
}: {
  params: Promise<{ tenantId: string; id: string }>;
}) {
  const { tenantId, id } = await params;
  return <OrderRecordScreen key={id} tenantId={tenantId} orderId={id === "new" ? null : id} />;
}
