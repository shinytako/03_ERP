import { UsersScreen } from "./users-screen";

export const dynamic = "force-dynamic";

export default async function UsersPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <UsersScreen tenantId={tenantId} />;
}
