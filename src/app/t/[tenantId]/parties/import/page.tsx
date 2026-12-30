import { ImportScreen } from "@/core/import/import-screen";

export const dynamic = "force-dynamic";

export default async function PartiesImportPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return (
    <ImportScreen
      tenantId={tenantId}
      moduleKey="partners"
      title="Importar terceros"
      permission="partners.parties.import"
    />
  );
}
