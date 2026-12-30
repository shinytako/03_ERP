import { ManufacturingHomeScreen } from "@/modules/manufacturing/screens/manufacturing-home-screen";

export const dynamic = "force-dynamic";

export default async function ManufacturingPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <ManufacturingHomeScreen tenantId={tenantId} />;
}
