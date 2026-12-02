import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { parseNonNegativeInteger, requireSalesOrganization } from "@/lib/sales/access";

export async function GET(request: Request) {
  const url = new URL(request.url); const orgId = url.searchParams.get("organizationId"); const dateText = url.searchParams.get("date");
  const auth = await requireSalesOrganization(orgId, "sales.cash_registers.view"); if ("response" in auth) return auth.response;
  const text = dateText && /^\d{4}-\d{2}-\d{2}$/.test(dateText) ? dateText : new Date().toISOString().slice(0,10); const date = new Date(`${text}T00:00:00.000Z`);
  const [register, invoices] = await Promise.all([
    prisma.cashRegister.findUnique({ where: { organizationId_cashDate: { organizationId: auth.organization.id, cashDate: date } }, include: { payments: true, closedBy: { select: { fullName: true, username: true } } } }),
    prisma.invoice.findMany({ where: { organizationId: auth.organization.id, invoiceDate: date }, select: { id: true, status: true, grossAmount: true, discountAmount: true, finalAmount: true, payments: { select: { amount: true } } } })
  ]);
  const sumBig = (method?: string) => register?.payments.filter(p => !method || p.method === method).reduce((a,p)=>a+p.amount,0n) ?? 0n;
  const sum = (method?: string) => sumBig(method).toString();
  const currentExpectedCash = (register?.openingCash ?? 0n) + sumBig("CASH");
  const gross = invoices.reduce((a,i)=>a+i.grossAmount,0n); const discount = invoices.reduce((a,i)=>a+i.discountAmount,0n); const final = invoices.reduce((a,i)=>a+i.finalAmount,0n); const invoicePaid = invoices.reduce((a,i)=>a+i.payments.reduce((b,p)=>b+p.amount,0n),0n); const paid = sumBig();
  return NextResponse.json({ date: text, register: register ? { id: register.id, status: register.status, openingCash: register.openingCash.toString(), expectedCash: (register.status === "OPEN" ? currentExpectedCash : register.expectedCash).toString(), actualCash: register.actualCash?.toString() ?? null, cashDifference: register.cashDifference?.toString() ?? null, closedAt: register.closedAt, closedBy: register.closedBy, cash: sum("CASH"), card: sum("CARD"), transfer: sum("TRANSFER"), other: sum("OTHER") } : null, summary: { invoiceCount: invoices.length, gross: gross.toString(), discount: discount.toString(), final: final.toString(), paid: paid.toString(), balance: (final-invoicePaid).toString() } });
}

const openSchema = z.object({ action: z.literal("open"), organizationId: z.string().min(1), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), openingCash: z.union([z.string(),z.number()]).default("0") });
const closeSchema = z.object({ action: z.literal("close").optional(), organizationId: z.string().min(1), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), actualCash: z.union([z.string(),z.number()]), notes: z.string().max(1000).optional().nullable() });
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const body = await request.json().catch(()=>null);
  if (body?.action === "open") {
    const opened = openSchema.safeParse(body); if (!opened.success) return NextResponse.json({ error: "اطلاعات افتتاح صندوق معتبر نیست." }, { status: 400 });
    const d = opened.data; const auth = await requireSalesOrganization(d.organizationId, "sales.cash_registers.open"); if ("response" in auth) return auth.response;
    try { const openingCash = parseNonNegativeInteger(d.openingCash, "موجودی اولیه صندوق"); const date = new Date(`${d.date}T00:00:00.000Z`); const register = await prisma.cashRegister.create({ data: { organizationId: d.organizationId, cashDate: date, openingCash } }); return NextResponse.json({ register: { id: register.id, status: register.status, openingCash: register.openingCash.toString() } }, { status: 201 }); }
    catch (error) { if ((error as {code?:string}).code === "P2002") return NextResponse.json({ error: "صندوق این روز قبلاً افتتاح شده است." }, { status: 409 }); return NextResponse.json({ error: error instanceof Error ? error.message : "افتتاح صندوق انجام نشد." }, { status: 400 }); }
  }
  const parsed = closeSchema.safeParse(body); if (!parsed.success) return NextResponse.json({ error: "مبلغ شمارش‌شده معتبر نیست." }, { status: 400 });
  const d=parsed.data; const auth=await requireSalesOrganization(d.organizationId,"sales.cash_registers.close"); if ("response" in auth) return auth.response;
  try {
    const actualCash=parseNonNegativeInteger(d.actualCash,"موجودی نقدی شمارش‌شده"); const date=new Date(`${d.date}T00:00:00.000Z`);
    const result=await prisma.$transaction(async tx=>{
      const register=await tx.cashRegister.findUnique({where:{organizationId_cashDate:{organizationId:d.organizationId,cashDate:date}},include:{payments:true}});
      if(!register) throw new Error("برای این روز هنوز صندوقی ایجاد نشده است."); if(register.status!=="OPEN") throw new Error("این صندوق قبلاً بسته شده است.");
      const cashPayments=register.payments.filter(p=>p.method==="CASH").reduce((a,p)=>a+p.amount,0n); const expected=register.openingCash+cashPayments; const difference=actualCash-expected;
      const closed=await tx.cashRegister.update({where:{id:register.id},data:{status:"CLOSED",expectedCash:expected,actualCash,cashDifference:difference,notes:d.notes||null,closedAt:new Date(),closedById:auth.user.id}});
      await tx.auditLog.create({data:{organizationId:d.organizationId,userId:auth.user.id,moduleKey:"sales",entityName:"CashRegister",recordId:register.id,actionKey:"close",changes:{after:{expectedCash:expected.toString(),actualCash:actualCash.toString(),cashDifference:difference.toString()}}}});
      return closed;
    });
    return NextResponse.json({register:{id:result.id,status:result.status,expectedCash:result.expectedCash.toString(),actualCash:result.actualCash?.toString(),cashDifference:result.cashDifference?.toString()}});
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"بستن صندوق انجام نشد."},{status:400});}
}
