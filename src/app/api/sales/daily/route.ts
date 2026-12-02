import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { parseNonNegativeInteger, requireSalesOrganization } from "@/lib/sales/access";

const rowSchema = z.object({ salesItemId: z.string().optional().nullable(), itemCode: z.string().trim().min(1).max(60), itemName: z.string().trim().min(1).max(160), unitPrice: z.union([z.string(), z.number()]), quantity: z.union([z.string(), z.number()]), discountAmount: z.union([z.string(), z.number()]).optional().default("0") });
const schema = z.object({ organizationId: z.string().min(1), saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), dailyDiscountAmount: z.union([z.string(), z.number()]).default("0"), notes: z.string().max(1000).optional().nullable(), rows: z.array(rowSchema).min(1).max(2000) });
const serialize = (sale: any) => ({ ...sale, totalQuantity: sale.totalQuantity.toString(), grossAmount: sale.grossAmount.toString(), detailDiscountAmount: sale.detailDiscountAmount.toString(), dailyDiscountAmount: sale.dailyDiscountAmount.toString(), totalDiscountAmount: sale.totalDiscountAmount.toString(), finalAmount: sale.finalAmount.toString(), details: sale.details.map((d: any) => ({ ...d, unitPrice: d.unitPrice.toString(), quantity: d.quantity.toString(), grossAmount: d.grossAmount.toString(), discountAmount: d.discountAmount.toString(), netAmount: d.netAmount.toString() })) });

export async function GET(request: Request) {
  const url = new URL(request.url); const orgId = url.searchParams.get("organizationId"); const saleDate = url.searchParams.get("saleDate");
  const auth = await requireSalesOrganization(orgId, "sales.daily_sales.view"); if ("response" in auth) return auth.response;
  if (!saleDate || !/^\d{4}-\d{2}-\d{2}$/.test(saleDate)) return NextResponse.json({ error: "تاریخ فروش معتبر نیست." }, { status: 400 });
  const date = new Date(`${saleDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== saleDate) return NextResponse.json({ error: "تاریخ فروش معتبر نیست." }, { status: 400 });
  const sale = await prisma.dailySale.findUnique({ where: { organizationId_saleDate: { organizationId: orgId!, saleDate: date } }, include: { details: { orderBy: { sortOrder: "asc" } } } });
  return NextResponse.json({ sale: sale ? serialize(sale) : null, organization: auth.organization });
}

export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اطلاعات فروش معتبر نیست.", details: parsed.error.flatten() }, { status: 400 });
  const d = parsed.data; const auth = await requireSalesOrganization(d.organizationId); if ("response" in auth) return auth.response;
  try {
    const dailyDiscount = parseNonNegativeInteger(d.dailyDiscountAmount, "تخفیف روزانه");
    const itemIds = [...new Set(d.rows.map(r => r.salesItemId).filter((x): x is string => Boolean(x)))];
    const catalogItems = itemIds.length ? await prisma.salesItem.findMany({ where: { id: { in: itemIds }, organizationId: d.organizationId } }) : [];
    if (catalogItems.length !== itemIds.length) return NextResponse.json({ error: "یکی از اقلام انتخاب‌شده متعلق به این مجموعه نیست." }, { status: 400 });
    const itemMap = new Map<string, (typeof catalogItems)[number]>(catalogItems.map(i => [i.id, i] as const));
    let totalQuantity = 0n, grossAmount = 0n, detailDiscountAmount = 0n;
    const details = d.rows.map((r, index) => {
      const unitPrice = parseNonNegativeInteger(r.unitPrice, "مبلغ واحد");
      const quantity = parseNonNegativeInteger(r.quantity, "تعداد");
      const discountAmount = parseNonNegativeInteger(r.discountAmount, "تخفیف ردیف");
      if (quantity <= 0n) throw new Error("تعداد هر ردیف باید بیشتر از صفر باشد.");
      const gross = unitPrice * quantity;
      if (discountAmount > gross) throw new Error(`تخفیف ردیف «${r.itemName}» از مبلغ آن بیشتر است.`);
      const item = r.salesItemId ? itemMap.get(r.salesItemId) : null;
      totalQuantity += quantity; grossAmount += gross; detailDiscountAmount += discountAmount;
      return { salesItemId: item?.id || null, itemCodeSnapshot: r.itemCode, itemNameSnapshot: r.itemName, unitPrice, quantity, grossAmount: gross, discountAmount, netAmount: gross - discountAmount, sortOrder: index };
    });
    if (dailyDiscount > grossAmount - detailDiscountAmount) return NextResponse.json({ error: "تخفیف روزانه نمی‌تواند از مبلغ باقی‌مانده پس از تخفیف ردیف‌ها بیشتر باشد." }, { status: 400 });
    const totalDiscount = detailDiscountAmount + dailyDiscount; const finalAmount = grossAmount - totalDiscount;
    const saleDate = new Date(`${d.saleDate}T00:00:00.000Z`);
    if (Number.isNaN(saleDate.getTime()) || saleDate.toISOString().slice(0,10) !== d.saleDate) return NextResponse.json({ error: "تاریخ فروش معتبر نیست." }, { status: 400 });
    const prior = await prisma.dailySale.findUnique({ where: { organizationId_saleDate: { organizationId: d.organizationId, saleDate } }, select: { id: true } });
    const permissionAuth = await requireSalesOrganization(d.organizationId, prior ? "sales.daily_sales.edit" : "sales.daily_sales.create");
    if ("response" in permissionAuth) return permissionAuth.response;
    const sale = await prisma.$transaction(async tx => {
      const existing = await tx.dailySale.findUnique({ where: { organizationId_saleDate: { organizationId: d.organizationId, saleDate } } });
      const saved = existing ? await tx.dailySale.update({ where: { id: existing.id }, data: { totalRows: details.length, totalQuantity, grossAmount, detailDiscountAmount, dailyDiscountAmount: dailyDiscount, totalDiscountAmount: totalDiscount, finalAmount, notes: d.notes || null, updatedById: auth.user.id, status: "SAVED" } }) : await tx.dailySale.create({ data: { organizationId: d.organizationId, saleDate, totalRows: details.length, totalQuantity, grossAmount, detailDiscountAmount, dailyDiscountAmount: dailyDiscount, totalDiscountAmount: totalDiscount, finalAmount, notes: d.notes || null, createdById: auth.user.id, updatedById: auth.user.id, status: "SAVED" } });
      await tx.dailySaleDetail.deleteMany({ where: { dailySaleId: saved.id } });
      await tx.dailySaleDetail.createMany({ data: details.map(row => ({ ...row, dailySaleId: saved.id })) });
      await tx.auditLog.create({ data: { organizationId: d.organizationId, userId: auth.user.id, moduleKey: "sales", entityName: "DailySale", recordId: saved.id, actionKey: existing ? "update" : "create", changes: { after: { saleDate: d.saleDate, totalRows: details.length, grossAmount: grossAmount.toString(), totalDiscount: totalDiscount.toString(), finalAmount: finalAmount.toString() } } } });
      return tx.dailySale.findUniqueOrThrow({ where: { id: saved.id }, include: { details: { orderBy: { sortOrder: "asc" } } } });
    });
    return NextResponse.json({ sale: serialize(sale) });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "ذخیره فروش انجام نشد." }, { status: 400 }); }
}
