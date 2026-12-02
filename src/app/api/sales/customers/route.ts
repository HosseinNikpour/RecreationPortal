import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { requireSalesOrganization } from "@/lib/sales/access";
import { normalizeIranMobile } from "@/lib/sales/customer";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const orgId = url.searchParams.get("organizationId");
  const mobile = normalizeIranMobile(url.searchParams.get("mobile") || "");
  const auth = await requireSalesOrganization(orgId, "sales.customers.view");
  if ("response" in auth) return auth.response;
  if (mobile.length < 4) return NextResponse.json({ customers: [] });
  const customers = await prisma.customer.findMany({
    where: { isActive: true, mobile: { contains: mobile } },
    select: { id: true, mobile: true, fullName: true },
    orderBy: { fullName: "asc" }, take: 10
  });
  return NextResponse.json({ customers });
}

const schema = z.object({ mobile: z.string().min(1).max(30), fullName: z.string().trim().min(2).max(160), notes: z.string().max(500).optional().nullable() });
export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const orgId = new URL(request.url).searchParams.get("organizationId");
  const auth = await requireSalesOrganization(orgId, "sales.customers.create");
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "نام و شماره موبایل معتبر وارد کنید." }, { status: 400 });
  const mobile = normalizeIranMobile(parsed.data.mobile);
  if (!/^09\d{9}$/.test(mobile)) return NextResponse.json({ error: "شماره موبایل باید به‌صورت ۱۱ رقمی و با ۰۹ شروع شود." }, { status: 400 });
  try {
    const customer = await prisma.customer.create({ data: { mobile, fullName: parsed.data.fullName, notes: parsed.data.notes || null } });
    await prisma.auditLog.create({ data: { organizationId: auth.organization.id, userId: auth.user.id, moduleKey: "sales", entityName: "Customer", recordId: customer.id, actionKey: "create", changes: { after: { mobile, fullName: customer.fullName } } } });
    return NextResponse.json({ customer: { id: customer.id, mobile: customer.mobile, fullName: customer.fullName } }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      const existing = await prisma.customer.findUnique({ where: { mobile }, select: { id: true, mobile: true, fullName: true } });
      if (existing) return NextResponse.json({ customer: existing, existing: true });
    }
    return NextResponse.json({ error: "ثبت مشتری انجام نشد." }, { status: 400 });
  }
}
