import { ClassificationsScreen } from "@/modules/catalog/screens/classifications-screen";

export const dynamic = "force-dynamic";

export default async function CatalogClassificationsPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <ClassificationsScreen tenantId={tenantId} />;
}
