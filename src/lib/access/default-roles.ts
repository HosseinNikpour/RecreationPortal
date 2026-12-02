import type { Prisma } from "@prisma/client";

/** Creates a small, predictable role set for each organization. */
export async function ensureOrganizationDefaultRoles(tx: Prisma.TransactionClient, organizationId: string) {
  const [manager, staff] = await Promise.all([
    tx.role.upsert({
      where: { organizationId_key: { organizationId, key: "ORG_MANAGER" } },
      update: { name: "مدیر مجموعه", isActive: true },
      create: { organizationId, key: "ORG_MANAGER", name: "مدیر مجموعه", description: "دسترسی کامل در محدوده همین مجموعه" }
    }),
    tx.role.upsert({
      where: { organizationId_key: { organizationId, key: "STAFF" } },
      update: { name: "کارمند مجموعه", isActive: true },
      create: { organizationId, key: "STAFF", name: "کارمند مجموعه", description: "دسترسی معمول برای ثبت و مشاهده فروش" }
    })
  ]);
  const permissions = await tx.permission.findMany({ where: { isActive: true }, select: { id: true, key: true } });
  if (permissions.length) {
    await tx.rolePermission.createMany({
      data: permissions.map((permission) => ({ roleId: manager.id, permissionId: permission.id })),
      skipDuplicates: true
    });
    const staffKeys = new Set([
      "dashboard.overview.view",
      "sales.daily_sales.view", "sales.daily_sales.create", "sales.daily_sales.edit",
      "sales.sales_items.view",
      "sales.customers.view", "sales.customers.create",
      "sales.invoices.view", "sales.invoices.create",
      "sales.cash_registers.view", "sales.cash_registers.open"
    ]);
    const staffPermissions = permissions.filter((permission) => staffKeys.has(permission.key));
    if (staffPermissions.length) {
      await tx.rolePermission.createMany({
        data: staffPermissions.map((permission) => ({ roleId: staff.id, permissionId: permission.id })),
        skipDuplicates: true
      });
    }
  }
  return { manager, staff };
}
