import { BranchesScreen } from "./branches-screen";

export const dynamic = "force-dynamic";

export default async function BranchesPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <BranchesScreen tenantId={tenantId} />;
}
