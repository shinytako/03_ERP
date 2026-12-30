import { KardexScreen } from "@/modules/inventory/screens/kardex-screen";

export const dynamic = "force-dynamic";

export default async function KardexPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <KardexScreen tenantId={tenantId} />;
}
