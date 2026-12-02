import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSystemAdminApi } from "@/lib/auth/admin";
import { verifySameOrigin } from "@/lib/auth/session";
const schema = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(300).optional().or(z.literal("")), permissionIds: z.array(z.string()).max(300) });
type Context = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: Context) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const { id } = await context.params; const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات نقش معتبر نیست." }, { status: 400 });
  const existing = await prisma.role.findUnique({ where: { id } }); if (!existing) return NextResponse.json({ error: "نقش پیدا نشد." }, { status: 404 });
  const permissions = await prisma.permission.findMany({ where: { id: { in: parsed.data.permissionIds }, isActive: true }, select: { id: true } });
  const role = await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId: id } });
    return tx.role.update({ where: { id }, data: { name: parsed.data.name, description: parsed.data.description || null, rolePermissions: { create: permissions.map((p) => ({ permissionId: p.id })) } } });
  });
  return NextResponse.json({ role });
}
export async function DELETE(request: Request, context: Context) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const { id } = await context.params; const role = await prisma.role.findUnique({ where: { id }, include: { _count: { select: { userRoles: true } } } });
  if (!role) return NextResponse.json({ error: "نقش پیدا نشد." }, { status: 404 });
  if (["ORG_MANAGER", "STAFF"].includes(role.key)) return NextResponse.json({ error: "نقش‌های پیش‌فرض قابل حذف نیستند." }, { status: 409 });
  if (role._count.userRoles) return NextResponse.json({ error: "این نقش به کاربران اختصاص داده شده است؛ ابتدا نقش کاربران را تغییر دهید." }, { status: 409 });
  await prisma.role.delete({ where: { id } }); return NextResponse.json({ success: true });
}
