import { RepairsHomeScreen } from "@/modules/repairs/screens/repairs-home-screen";

export const dynamic = "force-dynamic";

export default async function RepairsPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <RepairsHomeScreen tenantId={tenantId} />;
}
