import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { parseNonNegativeInteger, requireSalesOrganization } from "@/lib/sales/access";
const schema=z.object({organizationId:z.string().min(1),paymentDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),method:z.enum(["CASH","CARD","TRANSFER","OTHER"]),amount:z.union([z.string(),z.number()]),reference:z.string().max(100).optional().nullable()});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
 if(!(await verifySameOrigin(request)))return NextResponse.json({error:"درخواست نامعتبر است."},{status:403});
 const {id}=await params;const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"اطلاعات پرداخت معتبر نیست."},{status:400});
 const d=parsed.data;const auth=await requireSalesOrganization(d.organizationId,"sales.invoices.edit");if("response" in auth)return auth.response;
 try{const amount=parseNonNegativeInteger(d.amount,"مبلغ پرداخت");if(amount<=0n)throw new Error("مبلغ پرداخت باید بیشتر از صفر باشد.");const result=await prisma.$transaction(async tx=>{
  const invoice=await tx.invoice.findFirst({where:{id,organizationId:d.organizationId},include:{payments:true}});if(!invoice||invoice.status==="CANCELLED")throw new Error("فاکتور معتبر نیست.");
  const paid=invoice.payments.reduce((a,p)=>a+p.amount,0n);const balance=invoice.finalAmount-paid;if(amount>balance)throw new Error("مبلغ پرداخت از مانده فاکتور بیشتر است.");
  const paymentDate=new Date(`${d.paymentDate}T00:00:00.000Z`);const cash=await tx.cashRegister.findUnique({where:{organizationId_cashDate:{organizationId:d.organizationId,cashDate:paymentDate}}});if(!cash||cash.status!=="OPEN")throw new Error("ابتدا صندوق روز دریافت وجه را افتتاح کنید.");
  await tx.payment.create({data:{invoiceId:invoice.id,cashRegisterId:cash.id,createdById:auth.user.id,method:d.method,amount,reference:d.reference||null}});
  const newPaid=paid+amount;const status=newPaid===invoice.finalAmount?"PAID":"PARTIAL";await tx.invoice.update({where:{id:invoice.id},data:{status}});
  await tx.auditLog.create({data:{organizationId:d.organizationId,userId:auth.user.id,moduleKey:"sales",entityName:"Invoice",recordId:invoice.id,actionKey:"payment",changes:{after:{paymentAmount:amount.toString(),paidAmount:newPaid.toString(),balance:(invoice.finalAmount-newPaid).toString()}}}});
  return {paid:newPaid.toString(),balance:(invoice.finalAmount-newPaid).toString(),status};
 });return NextResponse.json(result);
 }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"ثبت پرداخت انجام نشد."},{status:400});}
}
