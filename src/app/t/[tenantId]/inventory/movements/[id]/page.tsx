import { MovementRecordScreen } from "@/modules/inventory/screens/movement-record-screen";

export const dynamic = "force-dynamic";

export default async function MovementPage({
  params,
}: {
  params: Promise<{ tenantId: string; id: string }>;
}) {
  const { tenantId, id } = await params;
  return (
    <MovementRecordScreen key={id} tenantId={tenantId} movementId={id === "new" ? null : id} />
  );
}
