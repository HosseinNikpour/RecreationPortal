import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSystemAdminApi } from "@/lib/auth/admin";
import { verifySameOrigin } from "@/lib/auth/session";
const schema = z.object({ key: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/), value: z.string().trim().min(1).max(160), description: z.string().trim().max(500).optional().or(z.literal("")), sortOrder: z.number().int().min(0).max(10000), isActive: z.boolean() });
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const { id } = await params; const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات واردشده معتبر نیست." }, { status: 400 });
  const current = await prisma.lookupItem.findFirst({ where: { id } });
  if (!current) return NextResponse.json({ error: "مورد پیدا نشد." }, { status: 404 });
  try { const item = await prisma.lookupItem.update({ where: { id }, data: { ...parsed.data, description: parsed.data.description || null } }); return NextResponse.json({ item }); }
  catch (error) { if ((error as { code?: string }).code === "P2002") return NextResponse.json({ error: "این کلید قبلاً در همین جدول ثبت شده است." }, { status: 409 }); throw error; }
}
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const { id } = await params; const item = await prisma.lookupItem.findFirst({ where: { id, users: { none: {} }, organizations: { none: {} }, memberships: { none: {} } } });
  if (!item) return NextResponse.json({ error: "مورد پیدا نشد یا در حال استفاده است." }, { status: 404 });
  await prisma.lookupItem.delete({ where: { id } }); return NextResponse.json({ success: true });
}
