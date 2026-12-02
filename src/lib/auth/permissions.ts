import { prisma } from "@/lib/prisma";

const organizationPermissionFilter = (permissionKey: string) => ({
  deletedAt: null,
  moduleAccess: {
    some: {
      isEnabled: true,
      module: {
        isActive: true,
        resources: { some: { permissions: { some: { key: permissionKey, isActive: true } } } }
      }
    }
  }
});

export async function userHasPermission(userId: string, permissionKey: string) {
  const membership = await prisma.organizationMember.findFirst({
    where: {
      userId,
      status: { key: "ACTIVE" },
      organization: organizationPermissionFilter(permissionKey),
      userRoles: { some: { role: { isActive: true, rolePermissions: { some: { permission: { key: permissionKey, isActive: true } } } } } }
    },
    select: { id: true }
  });
  return Boolean(membership);
}

export async function userHasOrganizationPermission(userId: string, organizationId: string, permissionKey: string) {
  const membership = await prisma.organizationMember.findFirst({
    where: {
      userId,
      organizationId,
      status: { key: "ACTIVE" },
      organization: organizationPermissionFilter(permissionKey),
      userRoles: { some: { role: { isActive: true, rolePermissions: { some: { permission: { key: permissionKey, isActive: true } } } } } }
    },
    select: { id: true }
  });
  return Boolean(membership);
}

export async function getUserLandingPath(_user: { id: string; isSystemAdmin: boolean }) {
  // Every authenticated user starts at the personal workspace dashboard.
  return "/dashboard";
}
