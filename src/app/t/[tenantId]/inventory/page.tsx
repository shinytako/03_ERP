import { InventoryHomeScreen } from "@/modules/inventory/screens/inventory-home-screen";

export const dynamic = "force-dynamic";

export default async function InventoryPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <InventoryHomeScreen tenantId={tenantId} />;
}
