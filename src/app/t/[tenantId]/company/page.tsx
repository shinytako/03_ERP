import { CompanyScreen } from "./company-screen";

export const dynamic = "force-dynamic";

export default async function CompanyPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <CompanyScreen tenantId={tenantId} />;
}
