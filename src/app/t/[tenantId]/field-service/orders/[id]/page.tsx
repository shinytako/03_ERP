import { OrderRecordScreen } from "@/modules/field-service/screens/order-record-screen";

export const dynamic = "force-dynamic";

export default async function OrderPage({
  params,
}: {
  params: Promise<{ tenantId: string; id: string }>;
}) {
  const { tenantId, id } = await params;
  return <OrderRecordScreen key={id} tenantId={tenantId} orderId={id === "new" ? null : id} />;
}
