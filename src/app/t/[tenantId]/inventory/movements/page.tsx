import { MovementsScreen } from "@/modules/inventory/screens/movements-screen";

export const dynamic = "force-dynamic";

export default async function MovementsPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <MovementsScreen tenantId={tenantId} />;
}
