import { UnitsScreen } from "@/modules/catalog/screens/units-screen";

export const dynamic = "force-dynamic";

export default async function CatalogUnitsPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <UnitsScreen tenantId={tenantId} />;
}
