import { DaysScreen } from "@/modules/field-service/screens/days-screen";

export const dynamic = "force-dynamic";

export default async function DaysPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return <DaysScreen tenantId={tenantId} />;
}
