import { PartiesScreen } from "@/modules/partners/screens/parties-screen";

export const dynamic = "force-dynamic";

export default async function PartiesPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <PartiesScreen tenantId={tenantId} />;
}
