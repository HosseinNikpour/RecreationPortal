import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSystemAdminApi } from "@/lib/auth/admin";
import { verifySameOrigin } from "@/lib/auth/session";

export async function GET() {
  const auth = await requireSystemAdminApi();
  if ("response" in auth) return auth.response;
  const [roles, organizations, permissions] = await Promise.all([
    prisma.role.findMany({ where: { organization: { deletedAt: null }, isActive: true }, include: { organization: { select: { name: true } }, rolePermissions: { select: { permissionId: true } }, _count: { select: { userRoles: true } } }, orderBy: [{ organization: { name: "asc" } }, { name: "asc" }] }),
    prisma.organization.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.permission.findMany({ where: { isActive: true }, select: { id: true, key: true, name: true, description: true, resource: { select: { name: true, module: { select: { name: true } } } }, action: { select: { name: true } } }, orderBy: [{ resource: { module: { sortOrder: "asc" } } }, { name: "asc" }] })
  ]);
  return NextResponse.json({ roles, organizations, permissions });
}

const schema = z.object({ organizationId: z.string().min(1), name: z.string().trim().min(2).max(80), description: z.string().trim().max(300).optional().or(z.literal("")), permissionIds: z.array(z.string()).max(300) });
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "نام نقش و مجموعه را بررسی کنید." }, { status: 400 });
  const org = await prisma.organization.findFirst({ where: { id: parsed.data.organizationId, deletedAt: null }, select: { id: true } });
  if (!org) return NextResponse.json({ error: "مجموعه انتخاب‌شده پیدا نشد." }, { status: 404 });
  const valid = await prisma.permission.findMany({ where: { id: { in: parsed.data.permissionIds }, isActive: true }, select: { id: true } });
  const key = `CUSTOM_${Date.now().toString(36).toUpperCase()}`;
  const role = await prisma.role.create({ data: { organizationId: org.id, key, name: parsed.data.name, description: parsed.data.description || null, rolePermissions: { create: valid.map((p) => ({ permissionId: p.id })) } }, include: { organization: { select: { name: true } }, _count: { select: { userRoles: true } }, rolePermissions: { select: { permissionId: true } } } });
  return NextResponse.json({ role }, { status: 201 });
}
