import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { requireSystemAdminApi } from "@/lib/auth/admin";

const schema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), title: z.string().trim().min(1).max(120), description: z.string().max(500).optional().nullable() });
export async function GET() {
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const holidays = await prisma.holidayDate.findMany({ orderBy: { date: "asc" } });
  return NextResponse.json({ holidays: holidays.map((h) => ({ ...h, date: h.date.toISOString().slice(0, 10) })) });
}
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi(); if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "تاریخ و عنوان تعطیلی را به‌درستی وارد کنید." }, { status: 400 });
  const { date, title, description } = parsed.data;
  try {
    const holiday = await prisma.holidayDate.create({ data: { date: new Date(`${date}T00:00:00.000Z`), title, description: description || null } });
    await prisma.auditLog.create({ data: { userId: auth.user.id, entityName: "HolidayDate", recordId: holiday.id, actionKey: "create", changes: { date, title } } });
    return NextResponse.json({ holiday: { ...holiday, date: date } }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return NextResponse.json({ error: "برای این تاریخ قبلاً تعطیلی ثبت شده است." }, { status: 409 });
    throw error;
  }
}
