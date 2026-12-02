import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSystemAdminApi } from "@/lib/auth/admin";
import { verifySameOrigin } from "@/lib/auth/session";
const schema = z.object({ name: z.string().trim().min(2).max(120), code: z.string().trim().max(40).regex(/^[A-Za-z0-9_-]+$/).optional().or(z.literal("")), description: z.string().trim().max(500).optional().nullable() });
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const { id } = await params; const parsed = schema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: "اطلاعات گروه معتبر نیست." }, { status: 400 });
  const data = parsed.data; const current = await prisma.organizationGroup.findFirst({ where: { id, deletedAt: null } }); if (!current) return NextResponse.json({ error: "گروه پیدا نشد." }, { status: 404 });
  const code = data.code ? data.code.toUpperCase() : null; if (code && await prisma.organizationGroup.findFirst({ where: { code, id: { not: id } } })) return NextResponse.json({ error: "کد گروه تکراری است." }, { status: 409 });
  const group = await prisma.organizationGroup.update({ where: { id }, data: { name: data.name, code, description: data.description || null } });
  await prisma.auditLog.create({ data: { userId: auth.user.id, moduleKey: "organizations", entityName: "OrganizationGroup", recordId: id, actionKey: "update", changes: { before: { name: current.name, code: current.code }, after: { name: group.name, code: group.code } } } });
  return NextResponse.json({ group });
}
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const { id } = await params; const group = await prisma.organizationGroup.findFirst({ where: { id, deletedAt: null }, include: { _count: { select: { organizations: { where: { deletedAt: null } } } } } });
  if (!group) return NextResponse.json({ error: "گروه پیدا نشد." }, { status: 404 });
  if (group._count.organizations) return NextResponse.json({ error: "این گروه هنوز به مجموعه متصل است. ابتدا مجموعه‌ها را از گروه خارج کنید." }, { status: 409 });
  await prisma.organizationGroup.update({ where: { id }, data: { deletedAt: new Date() } });
  await prisma.auditLog.create({ data: { userId: auth.user.id, moduleKey: "organizations", entityName: "OrganizationGroup", recordId: id, actionKey: "soft_delete", changes: { before: { name: group.name, code: group.code } } } });
  return NextResponse.json({ success: true });
}
