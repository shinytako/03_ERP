import { CatalogRecordScreen } from "@/modules/catalog/screens/catalog-record-screen";

export const dynamic = "force-dynamic";

export default async function CatalogItemPage({
  params,
}: {
  params: Promise<{ tenantId: string; id: string }>;
}) {
  const { tenantId, id } = await params;
  return <CatalogRecordScreen tenantId={tenantId} itemId={id} />;
}
