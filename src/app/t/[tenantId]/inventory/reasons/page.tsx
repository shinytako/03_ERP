import { ReasonsScreen } from "@/modules/inventory/screens/reasons-screen";

export const dynamic = "force-dynamic";

export default async function ReasonsPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <ReasonsScreen tenantId={tenantId} />;
}
