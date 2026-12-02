import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSystemAdminApi } from "@/lib/auth/admin";
import { verifySameOrigin } from "@/lib/auth/session";

export async function GET(request: Request) {
  const auth = await requireSystemAdminApi();
  if ("response" in auth) return auth.response;
  const groupId = new URL(request.url).searchParams.get("groupId");
  if (groupId) {
    const group = await prisma.lookupGroup.findFirst({ where: { id: groupId, isActive: true }, include: { items: { orderBy: [{ sortOrder: "asc" }, { value: "asc" }] } } });
    if (!group) return NextResponse.json({ error: "جدول پیدا نشد." }, { status: 404 });
    return NextResponse.json({ group });
  }
  const groups = await prisma.lookupGroup.findMany({
    where: { isActive: true },
    select: { id: true, key: true, name: true, description: true, isSystem: true, _count: { select: { items: true } } },
    orderBy: { name: "asc" }
  });
  return NextResponse.json({ groups });
}

const createSchema = z.object({
  groupId: z.string().min(1), key: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/),
  value: z.string().trim().min(1).max(160), description: z.string().trim().max(500).optional().or(z.literal("")),
  sortOrder: z.number().int().min(0).max(10000).default(0), isActive: z.boolean().default(true)
});
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const auth = await requireSystemAdminApi();
  if ("response" in auth) return auth.response;
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "عنوان و کلید معتبر وارد کنید." }, { status: 400 });
  const group = await prisma.lookupGroup.findFirst({ where: { id: parsed.data.groupId, isActive: true } });
  if (!group) return NextResponse.json({ error: "جدول اطلاعات پایه پیدا نشد." }, { status: 404 });
  try {
    const item = await prisma.lookupItem.create({ data: { ...parsed.data, description: parsed.data.description || null } });
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return NextResponse.json({ error: "این کلید قبلاً در همین جدول ثبت شده است." }, { status: 409 });
    throw error;
  }
}
