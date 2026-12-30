import { FieldServiceHomeScreen } from "@/modules/field-service/screens/field-service-home-screen";

export const dynamic = "force-dynamic";

export default async function FieldServicePage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <FieldServiceHomeScreen tenantId={tenantId} />;
}
