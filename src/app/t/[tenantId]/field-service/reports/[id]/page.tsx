import { ReportRecordScreen } from "@/modules/field-service/screens/report-record-screen";

export const dynamic = "force-dynamic";

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string; id: string }>;
  searchParams: Promise<{ order?: string | string[] }>;
}) {
  const { tenantId, id } = await params;
  const { order } = await searchParams;
  return (
    <ReportRecordScreen
      key={id}
      tenantId={tenantId}
      reportId={id === "new" ? null : id}
      orderId={typeof order === "string" ? order : null}
    />
  );
}
