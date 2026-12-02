import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { requireSalesOrganization } from "@/lib/sales/access";

const schema = z.object({ organizationId: z.string().min(1), code: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(160), reportCategoryId: z.string().min(1), defaultPrice: z.string().regex(/^\d+$/), description: z.string().max(500).optional().nullable() });
export async function GET(request: Request) {
  const orgId = new URL(request.url).searchParams.get("organizationId");
  const auth = await requireSalesOrganization(orgId, "sales.sales_items.view");
  if ("response" in auth) return auth.response;
  const [items, reportCategories] = await Promise.all([
    prisma.salesItem.findMany({ where: { organizationId: auth.organization.id }, include: { reportCategory: true }, orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
    prisma.salesReportCategory.findMany({ where: { organizationId: auth.organization.id, isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } })
  ]);
  return NextResponse.json({ items: items.map(x => ({ ...x, defaultPrice: x.defaultPrice.toString() })), reportCategories, organization: auth.organization });
}
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات قلم فروش معتبر نیست." }, { status: 400 });
  const d = parsed.data;
  const auth = await requireSalesOrganization(d.organizationId, "sales.sales_items.create");
  if ("response" in auth) return auth.response;
  if (d.reportCategoryId && !(await prisma.salesReportCategory.findFirst({ where: { id: d.reportCategoryId, organizationId: auth.organization.id, isActive: true } }))) return NextResponse.json({ error: "گروه گزارش انتخاب‌شده معتبر نیست." }, { status: 400 });
  try {
    const item = await prisma.salesItem.create({ data: { organizationId: d.organizationId, code: d.code, name: d.name, reportCategoryId: d.reportCategoryId || null, defaultPrice: BigInt(d.defaultPrice), description: d.description || null } });
    await prisma.auditLog.create({ data: { organizationId: d.organizationId, userId: auth.user.id, moduleKey: "sales", entityName: "SalesItem", recordId: item.id, actionKey: "create", changes: { after: { code: item.code, name: item.name } } } });
    return NextResponse.json({ item: { ...item, defaultPrice: item.defaultPrice.toString() } }, { status: 201 });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return NextResponse.json({ error: "کد کالا در این مجموعه قبلاً ثبت شده است." }, { status: 409 });
    throw e;
  }
}
