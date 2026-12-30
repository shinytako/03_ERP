import { ModulesScreen } from "./modules-screen";

export const dynamic = "force-dynamic";

export default async function ModulesPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <ModulesScreen tenantId={tenantId} />;
}
