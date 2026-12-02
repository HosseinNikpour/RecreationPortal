import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { requireSystemAdminApi } from "@/lib/auth/admin";
const schema = z.object({ organizationId: z.string().min(1), name: z.string().trim().min(1).max(100), sortOrder: z.number().int().min(0).max(10000).default(0) });
export async function GET(request: Request) {
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const organizationId = new URL(request.url).searchParams.get("organizationId");
  if (!organizationId) return NextResponse.json({ error: "مجموعه مشخص نشده است." }, { status: 400 });
  const categories = await prisma.salesReportCategory.findMany({ where: { organizationId }, include: { _count: { select: { items: true } } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return NextResponse.json({ categories });
}
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "نام گروه گزارش معتبر نیست." }, { status: 400 });
  const org = await prisma.organization.findFirst({ where: { id: parsed.data.organizationId, deletedAt: null }, select: { id: true } });
  if (!org) return NextResponse.json({ error: "مجموعه پیدا نشد." }, { status: 404 });
  try { const category = await prisma.salesReportCategory.create({ data: parsed.data }); return NextResponse.json({ category }, { status: 201 }); }
  catch (error) { if ((error as { code?: string }).code === "P2002") return NextResponse.json({ error: "این گروه برای مجموعه انتخاب‌شده وجود دارد." }, { status: 409 }); throw error; }
}
