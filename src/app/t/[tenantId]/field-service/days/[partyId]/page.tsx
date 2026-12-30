import { PartyDaysScreen } from "@/modules/field-service/screens/party-days-screen";

export const dynamic = "force-dynamic";

export default async function PartyDaysPage({
  params,
}: {
  params: Promise<{ tenantId: string; partyId: string }>;
}) {
  const { tenantId, partyId } = await params;
  return <PartyDaysScreen key={partyId} tenantId={tenantId} partyId={partyId} />;
}
