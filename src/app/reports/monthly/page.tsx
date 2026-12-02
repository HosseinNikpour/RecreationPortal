import { AppShell } from "@/components/layout/app-shell";
import { MonthlySalesReport } from "@/components/reports/monthly-sales-report";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

export default async function MonthlySalesReportPage({ searchParams }: { searchParams: Promise<{ organizationId?: string }> }) {
  const user = await requireUser();
  const query = await searchParams;
  const organizations = await prisma.organization.findMany({
    where: {
      deletedAt: null,
      ...(user.isSystemAdmin ? {} : { members: { some: { userId: user.id, status: { key: "ACTIVE" } } } }),
      moduleAccess: { some: { module: { key: "sales", isActive: true }, isEnabled: true } },
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const initialOrganizationId = organizations.some((organization) => organization.id === query.organizationId)
    ? query.organizationId!
    : organizations[0]?.id || "";
  return <AppShell>{organizations.length ? <MonthlySalesReport organizations={organizations} initialOrganizationId={initialOrganizationId}/> : <div className="section-card"><h2>مجموعه‌ای در دسترس نیست</h2><p>برای مشاهده گزارش، باید عضو یک مجموعه فعال باشید و ماژول فروش آن مجموعه فعال باشد.</p></div>}</AppShell>;
}
