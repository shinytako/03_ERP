import { WarehousesScreen } from "@/modules/inventory/screens/warehouses-screen";

export const dynamic = "force-dynamic";

export default async function WarehousesPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <WarehousesScreen tenantId={tenantId} />;
}
