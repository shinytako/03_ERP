import { FolioSeriesScreen } from "./folio-series-screen";

export const dynamic = "force-dynamic";

export default async function FolioSeriesPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <FolioSeriesScreen tenantId={tenantId} />;
}
