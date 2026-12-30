import { RolesScreen } from "./roles-screen";

export const dynamic = "force-dynamic";

export default async function RolesPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <RolesScreen tenantId={tenantId} />;
}
