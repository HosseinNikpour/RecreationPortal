import { AppShell } from "@/components/layout/app-shell";
import { LookupsManager } from "@/components/admin/lookups-manager";
import { requireSystemAdminPage } from "@/lib/auth/admin";
import { prisma } from "@/lib/prisma";
export default async function LookupsPage() {
  await requireSystemAdminPage();
  const [groups, organizations] = await Promise.all([
    prisma.lookupGroup.findMany({ where: { isActive: true }, select: { id: true, key: true, name: true, description: true, isSystem: true, _count: { select: { items: true } } }, orderBy: { name: "asc" } }),
    prisma.organization.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } })
  ]);
  return <AppShell><LookupsManager initialGroups={groups} organizations={organizations} /></AppShell>;
}
