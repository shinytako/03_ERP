import { ImportScreen } from "@/core/import/import-screen";

export const dynamic = "force-dynamic";

export default async function CatalogImportPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  return (
    <ImportScreen
      tenantId={tenantId}
      moduleKey="catalog"
      title="Importar productos/servicios"
      permission="catalog.items.import"
    />
  );
}
