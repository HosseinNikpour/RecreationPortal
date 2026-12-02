import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { requireSalesOrganization } from "@/lib/sales/access";
const schema = z.object({ organizationId: z.string(), code: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(160), reportCategoryId: z.string().min(1), defaultPrice: z.string().regex(/^\d+$/), description: z.string().max(500).optional().nullable(), isActive: z.boolean().default(true) });
type Context = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: Context) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const { id } = await context.params; const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات قلم فروش معتبر نیست." }, { status: 400 });
  const d = parsed.data; const auth = await requireSalesOrganization(d.organizationId, "sales.sales_items.edit"); if ("response" in auth) return auth.response;
  const existing = await prisma.salesItem.findFirst({ where: { id, organizationId: d.organizationId } }); if (!existing) return NextResponse.json({ error: "قلم فروش پیدا نشد." }, { status: 404 });
  if (d.reportCategoryId && !(await prisma.salesReportCategory.findFirst({ where: { id: d.reportCategoryId, organizationId: auth.organization.id, isActive: true } }))) return NextResponse.json({ error: "گروه گزارش انتخاب‌شده معتبر نیست." }, { status: 400 });
  try {
    const item = await prisma.salesItem.update({ where: { id }, data: { code: d.code, name: d.name, reportCategoryId: d.reportCategoryId || null, defaultPrice: BigInt(d.defaultPrice), description: d.description || null, isActive: d.isActive } });
    await prisma.auditLog.create({ data: { organizationId: d.organizationId, userId: auth.user.id, moduleKey: "sales", entityName: "SalesItem", recordId: id, actionKey: "update", changes: { before: { code: existing.code, name: existing.name, isActive: existing.isActive }, after: { code: item.code, name: item.name, isActive: item.isActive } } } });
    return NextResponse.json({ item: { ...item, defaultPrice: item.defaultPrice.toString() } });
  } catch (e) { if ((e as { code?: string }).code === "P2002") return NextResponse.json({ error: "کد کالا در این مجموعه قبلاً ثبت شده است." }, { status: 409 }); throw e; }
}
export async function DELETE(request: Request, context: Context) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const { id } = await context.params; const orgId = new URL(request.url).searchParams.get("organizationId"); const auth = await requireSalesOrganization(orgId, "sales.sales_items.delete"); if ("response" in auth) return auth.response;
  const item = await prisma.salesItem.findFirst({ where: { id, organizationId: orgId! } }); if (!item) return NextResponse.json({ error: "قلم فروش پیدا نشد." }, { status: 404 });
  const updated = await prisma.salesItem.update({ where: { id }, data: { isActive: false } });
  await prisma.auditLog.create({ data: { organizationId: orgId!, userId: auth.user.id, moduleKey: "sales", entityName: "SalesItem", recordId: id, actionKey: "deactivate" } });
  return NextResponse.json({ item: { id: updated.id, isActive: updated.isActive } });
}
