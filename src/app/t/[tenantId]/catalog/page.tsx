import { CatalogScreen } from "@/modules/catalog/screens/catalog-screen";

export const dynamic = "force-dynamic";

export default async function CatalogPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <CatalogScreen tenantId={tenantId} />;
}
