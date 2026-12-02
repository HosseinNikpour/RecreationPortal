import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { requireSystemAdminApi } from "@/lib/auth/admin";
type Context = { params: Promise<{ id: string }> };
export async function DELETE(request: Request, context: Context) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const holiday = await prisma.holidayDate.findUnique({ where: { id } });
  if (!holiday) return NextResponse.json({ error: "تعطیلی موردنظر پیدا نشد." }, { status: 404 });
  await prisma.holidayDate.delete({ where: { id } });
  await prisma.auditLog.create({ data: { userId: auth.user.id, entityName: "HolidayDate", recordId: id, actionKey: "delete", changes: { date: holiday.date.toISOString().slice(0, 10), title: holiday.title } } });
  return NextResponse.json({ success: true });
}

const updateSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), title: z.string().trim().min(1).max(120), description: z.string().max(500).optional().nullable() });
export async function PATCH(request: Request, context: Context) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const { id } = await context.params; const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "تاریخ و عنوان تعطیلی را به‌درستی وارد کنید." }, { status: 400 });
  try {
    const holiday = await prisma.holidayDate.update({ where: { id }, data: { date: new Date(`${parsed.data.date}T00:00:00.000Z`), title: parsed.data.title, description: parsed.data.description || null } });
    await prisma.auditLog.create({ data: { userId: auth.user.id, entityName: "HolidayDate", recordId: id, actionKey: "update", changes: { date: parsed.data.date, title: parsed.data.title } } });
    return NextResponse.json({ holiday: { ...holiday, date: parsed.data.date } });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return NextResponse.json({ error: "برای این تاریخ قبلاً تعطیلی ثبت شده است." }, { status: 409 });
    if ((error as { code?: string }).code === "P2025") return NextResponse.json({ error: "تعطیلی موردنظر پیدا نشد." }, { status: 404 });
    throw error;
  }
}
