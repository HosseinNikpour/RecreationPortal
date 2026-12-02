import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/session";

export async function requireSalesOrganization(organizationId: string | null | undefined, permissionKey?: string) {
  const user = await getCurrentUser();
  if (!user) return { response: NextResponse.json({ error: "برای ادامه وارد سامانه شوید." }, { status: 401 }) } as const;
  if (!organizationId) return { response: NextResponse.json({ error: "مجموعه مشخص نشده است." }, { status: 400 }) } as const;

  const organization = await prisma.organization.findFirst({
    where: {
      id: organizationId,
      deletedAt: null,
      ...(user.isSystemAdmin ? {} : { members: { some: { userId: user.id, status: { key: "ACTIVE" } } } })
    },
    select: {
      id: true, name: true, code: true,
      moduleAccess: { where: { module: { key: "sales", isActive: true } }, select: { isEnabled: true } }
    }
  });
  if (!organization) return { response: NextResponse.json({ error: "به این مجموعه دسترسی ندارید." }, { status: 403 }) } as const;
  if (!organization.moduleAccess[0]?.isEnabled) return { response: NextResponse.json({ error: "ماژول فروش برای این مجموعه فعال نیست." }, { status: 403 }) } as const;

  if (permissionKey && !user.isSystemAdmin) {
    const member = await prisma.organizationMember.findFirst({
      where: { organizationId, userId: user.id, status: { key: "ACTIVE" } },
      include: {
        userRoles: {
          where: { role: { isActive: true } },
          include: {
            role: {
              include: {
                rolePermissions: {
                  where: { permission: { isActive: true } },
                  include: { permission: { select: { key: true } } }
                }
              }
            }
          }
        }
      }
    });
    const granted = member?.userRoles.some(ur => ur.role.rolePermissions.some(rp => rp.permission.key === permissionKey)) ?? false;
    if (!granted) return { response: NextResponse.json({ error: "برای انجام این عملیات مجوز ندارید." }, { status: 403 }) } as const;
  }
  return { user, organization } as const;
}

export function parseNonNegativeInteger(value: unknown, label: string) {
  const raw = String(value ?? "0").replace(/[۰-۹]/g, c => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c))).replace(/[٠-٩]/g, c => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/[٬,\s]/g, "");
  if (!/^\d+$/.test(raw)) throw new Error(`${label} باید عدد صحیح و غیرمنفی باشد.`);
  return BigInt(raw);
}
