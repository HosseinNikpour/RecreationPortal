import { AppShell } from "@/components/layout/app-shell";
import { RolesManager } from "@/components/admin/roles-manager";
import { requireSystemAdminPage } from "@/lib/auth/admin";
import { prisma } from "@/lib/prisma";
export default async function AccessPage() {
  await requireSystemAdminPage();
  const [roles, organizations, permissions] = await Promise.all([
    prisma.role.findMany({ where: { organization: { deletedAt: null }, isActive: true }, include: { organization: { select: { name: true } }, rolePermissions: { select: { permissionId: true } }, _count: { select: { userRoles: true } } }, orderBy: [{ organization: { name: "asc" } }, { name: "asc" }] }),
    prisma.organization.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.permission.findMany({ where: { isActive: true }, select: { id: true, key: true, name: true, description: true, resource: { select: { name: true, module: { select: { name: true } } } }, action: { select: { name: true } } }, orderBy: [{ resource: { module: { sortOrder: "asc" } } }, { name: "asc" }] })
  ]);
  return <AppShell><RolesManager initialRoles={roles} organizations={organizations} permissions={permissions} /></AppShell>;
}
