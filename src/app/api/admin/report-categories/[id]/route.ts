import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { requireSystemAdminApi } from "@/lib/auth/admin";
type Context = { params: Promise<{ id: string }> };
const schema = z.object({ name: z.string().trim().min(1).max(100), sortOrder: z.number().int().min(0).max(10000).default(0), isActive: z.boolean().default(true) });
export async function PATCH(request: Request, context: Context) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const { id } = await context.params; const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات گروه معتبر نیست." }, { status: 400 });
  try { const category = await prisma.salesReportCategory.update({ where: { id }, data: parsed.data }); return NextResponse.json({ category }); }
  catch (error) { if ((error as { code?: string }).code === "P2002") return NextResponse.json({ error: "این نام قبلاً برای مجموعه ثبت شده است." }, { status: 409 }); if ((error as { code?: string }).code === "P2025") return NextResponse.json({ error: "گروه پیدا نشد." }, { status: 404 }); throw error; }
}
export async function DELETE(request: Request, context: Context) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const { id } = await context.params;
  try { await prisma.salesReportCategory.delete({ where: { id } }); return NextResponse.json({ success: true }); }
  catch (error) { if ((error as { code?: string }).code === "P2025") return NextResponse.json({ error: "گروه پیدا نشد." }, { status: 404 }); throw error; }
}
