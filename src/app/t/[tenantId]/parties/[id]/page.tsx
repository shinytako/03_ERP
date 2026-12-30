import { PartyRecordScreen } from "@/modules/partners/screens/party-record-screen";

export const dynamic = "force-dynamic";

export default async function PartyPage({
  params,
}: {
  params: Promise<{ tenantId: string; id: string }>;
}) {
  const { tenantId, id } = await params;
  return <PartyRecordScreen tenantId={tenantId} partyId={id} />;
}
