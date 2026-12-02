import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { parseNonNegativeInteger, requireSalesOrganization } from "@/lib/sales/access";

export async function GET(request: Request) {
  const url = new URL(request.url); const orgId = url.searchParams.get("organizationId"); const dateText = url.searchParams.get("date");
  const auth = await requireSalesOrganization(orgId, "sales.invoices.view"); if ("response" in auth) return auth.response;
  const date = dateText && /^\d{4}-\d{2}-\d{2}$/.test(dateText) ? new Date(`${dateText}T00:00:00.000Z`) : new Date(new Date().toISOString().slice(0,10)+"T00:00:00.000Z");
  const [items, invoices, openInvoices, cashRegister] = await Promise.all([
    prisma.salesItem.findMany({ where: { organizationId: auth.organization.id, isActive: true }, select: { id: true, code: true, name: true, defaultPrice: true, reportCategory: { select: { name: true } } }, orderBy: { name: "asc" } }),
    prisma.invoice.findMany({ where: { organizationId: auth.organization.id, invoiceDate: date }, include: { customer: { select: { fullName: true, mobile: true } }, payments: { select: { amount: true, method: true } }, createdBy: { select: { fullName: true, username: true } }, details: true }, orderBy: { createdAt: "desc" } }),
    prisma.invoice.findMany({ where: { organizationId: auth.organization.id, status: { in: ["UNPAID", "PARTIAL"] } }, include: { customer: { select: { fullName: true, mobile: true } }, payments: { select: { amount: true, method: true } }, createdBy: { select: { fullName: true, username: true } } }, orderBy: { invoiceDate: "asc" }, take: 100 }),
    prisma.cashRegister.findUnique({ where: { organizationId_cashDate: { organizationId: auth.organization.id, cashDate: date } }, include: { payments: { select: { amount: true, method: true } } } })
  ]);
  const serializeInvoice = (i: typeof invoices[number]) => ({ ...i, grossAmount: i.grossAmount.toString(), discountAmount: i.discountAmount.toString(), finalAmount: i.finalAmount.toString(), details: i.details.map(d => ({ ...d, unitPrice: d.unitPrice.toString(), quantity: d.quantity.toString(), grossAmount: d.grossAmount.toString(), discountAmount: d.discountAmount.toString(), netAmount: d.netAmount.toString() })), payments: i.payments.map(p => ({ ...p, amount: p.amount.toString() })) });
  return NextResponse.json({ items: items.map(i => ({ ...i, defaultPrice: i.defaultPrice.toString() })), invoices: invoices.map(serializeInvoice), openInvoices: openInvoices.map(i => ({ ...i, grossAmount: i.grossAmount.toString(), discountAmount: i.discountAmount.toString(), finalAmount: i.finalAmount.toString(), payments: i.payments.map(p => ({ ...p, amount: p.amount.toString() })) })), cashRegister: cashRegister ? { ...cashRegister, openingCash: cashRegister.openingCash.toString(), expectedCash: cashRegister.expectedCash.toString(), actualCash: cashRegister.actualCash?.toString() ?? null, cashDifference: cashRegister.cashDifference?.toString() ?? null, payments: cashRegister.payments.map(p => ({ ...p, amount: p.amount.toString() })) } : null });
}

const paymentSchema = z.object({ method: z.enum(["CASH", "CARD", "TRANSFER", "OTHER"]), amount: z.union([z.string(), z.number()]), reference: z.string().max(100).optional().nullable() });
const schema = z.object({ organizationId: z.string().min(1), customerId: z.string().min(1), invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), discountAmount: z.union([z.string(), z.number()]).default("0"), notes: z.string().max(1000).optional().nullable(), payments: z.array(paymentSchema).max(10).optional(), paymentMethod: z.enum(["CASH", "CARD", "TRANSFER", "OTHER"]).optional(), paymentAmount: z.union([z.string(), z.number()]).default("0"), paymentReference: z.string().max(100).optional().nullable(), rows: z.array(z.object({ salesItemId: z.string().min(1), quantity: z.union([z.string(), z.number()]), unitPrice: z.union([z.string(), z.number()]), discountAmount: z.union([z.string(), z.number()]).default("0") })).min(1).max(100) });
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: "اطلاعات فاکتور معتبر نیست." }, { status: 400 });
  const d = parsed.data; const auth = await requireSalesOrganization(d.organizationId, "sales.invoices.create"); if ("response" in auth) return auth.response;
  const customer = await prisma.customer.findFirst({ where: { id: d.customerId, isActive: true } }); if (!customer) return NextResponse.json({ error: "مشتری انتخاب‌شده معتبر نیست." }, { status: 400 });
  const date = new Date(`${d.invoiceDate}T00:00:00.000Z`); if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== d.invoiceDate) return NextResponse.json({ error: "تاریخ فاکتور معتبر نیست." }, { status: 400 });
  try {
    const itemIds = [...new Set(d.rows.map(r => r.salesItemId))];
    const items = await prisma.salesItem.findMany({ where: { id: { in: itemIds }, organizationId: d.organizationId, isActive: true }, include: { reportCategory: true } });
    if (items.length !== itemIds.length) return NextResponse.json({ error: "یکی از اقلام انتخابی فعال نیست یا متعلق به این مجموعه نیست." }, { status: 400 });
    const itemMap = new Map<string, (typeof items)[number]>(items.map(i => [i.id, i] as const)); let gross = 0n; let lineDiscount = 0n;
    const details = d.rows.map((r, index) => { const item = itemMap.get(r.salesItemId)!; const qty = parseNonNegativeInteger(r.quantity, "تعداد"); const price = parseNonNegativeInteger(r.unitPrice, "قیمت واحد"); const discount = parseNonNegativeInteger(r.discountAmount, "تخفیف ردیف"); if (qty <= 0n) throw new Error("تعداد باید بیشتر از صفر باشد."); const rowGross = qty * price; if (discount > rowGross) throw new Error(`تخفیف «${item.name}» بیشتر از مبلغ ردیف است.`); gross += rowGross; lineDiscount += discount; return { salesItemId: item.id, itemCodeSnapshot: item.code, itemNameSnapshot: item.name, reportCategorySnapshot: item.reportCategory?.name ?? null, unitPrice: price, quantity: qty, grossAmount: rowGross, discountAmount: discount, netAmount: rowGross-discount, sortOrder: index }; });
    const invoiceDiscount = parseNonNegativeInteger(d.discountAmount, "تخفیف فاکتور"); const available = gross-lineDiscount; if (invoiceDiscount > available) throw new Error("تخفیف فاکتور از مبلغ باقی‌مانده بیشتر است."); const finalAmount = available-invoiceDiscount;
    const paymentInputs = d.payments ?? (parseNonNegativeInteger(d.paymentAmount, "مبلغ پرداخت") > 0n && d.paymentMethod ? [{ method: d.paymentMethod, amount: d.paymentAmount, reference: d.paymentReference }] : []);
    const payments = paymentInputs.map(p => ({ method: p.method, amount: parseNonNegativeInteger(p.amount, "مبلغ پرداخت"), reference: p.reference || null })).filter(p => p.amount > 0n);
    const payAmount = payments.reduce((sum, p) => sum + p.amount, 0n);
    if (payAmount > finalAmount) throw new Error("مجموع پرداخت‌ها نمی‌تواند از مبلغ فاکتور بیشتر باشد.");
    const result = await prisma.$transaction(async tx => {
      const cash = await tx.cashRegister.findUnique({ where: { organizationId_cashDate: { organizationId: d.organizationId, cashDate: date } } });
      if (!cash) throw new Error("ابتدا صندوق روزانه این مجموعه را افتتاح کنید.");
      if (cash.status !== "OPEN") throw new Error("صندوق این روز بسته شده است. برای ثبت فاکتور جدید ابتدا باید روز جدید یا فرایند اصلاح صندوق انجام شود.");
      const invoiceNo = `F-${auth.organization.code}-${d.invoiceDate.replaceAll("-", "")}-${randomBytes(3).toString("hex").toUpperCase()}`;
      const invoice = await tx.invoice.create({ data: { invoiceNo, organizationId: d.organizationId, customerId: customer.id, invoiceDate: date, grossAmount: gross, discountAmount: lineDiscount+invoiceDiscount, finalAmount, status: payAmount === finalAmount ? "PAID" : payAmount > 0n ? "PARTIAL" : "UNPAID", notes: d.notes || null, createdById: auth.user.id, details: { create: details } } });
      for (const payment of payments) await tx.payment.create({ data: { invoiceId: invoice.id, cashRegisterId: cash.id, createdById: auth.user.id, method: payment.method, amount: payment.amount, reference: payment.reference } });
      await tx.auditLog.create({ data: { organizationId: d.organizationId, userId: auth.user.id, moduleKey: "sales", entityName: "Invoice", recordId: invoice.id, actionKey: "create", changes: { after: { invoiceNo, finalAmount: finalAmount.toString(), paymentAmount: payAmount.toString() } } } });
      return invoice;
    });
    return NextResponse.json({ invoice: { id: result.id, invoiceNo: result.invoiceNo, finalAmount: result.finalAmount.toString() } }, { status: 201 });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "صدور فاکتور انجام نشد." }, { status: 400 }); }
}
