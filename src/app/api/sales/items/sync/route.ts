import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/auth/session";
import { requireSalesOrganization } from "@/lib/sales/access";

export async function POST(request: Request) {
  if (!(await verifySameOrigin(request))) return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 403 });
  const body = await request.json().catch(() => null) as { organizationId?: unknown } | null;
  const organizationId = typeof body?.organizationId === "string" ? body.organizationId : null;
  const auth = await requireSalesOrganization(organizationId, "sales.sales_items.create");
  if ("response" in auth) return auth.response;

  const [existingItems, historicalDetails] = await Promise.all([
    prisma.salesItem.findMany({ where: { organizationId: auth.organization.id }, select: { code: true } }),
    prisma.dailySaleDetail.findMany({
      where: { dailySale: { organizationId: auth.organization.id }, salesItemId: null },
      select: { itemCodeSnapshot: true, itemNameSnapshot: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const existingCodes = new Set(existingItems.map((item) => item.code.trim()));
  const missing = new Map<string, string>();
  for (const detail of historicalDetails) {
    const code = detail.itemCodeSnapshot.trim();
    if (code && !existingCodes.has(code) && !missing.has(code)) missing.set(code, detail.itemNameSnapshot.trim() || code);
  }
  if (!missing.size) return NextResponse.json({ created: 0, message: "قلم تاریخی جدیدی برای افزودن وجود نداشت." });

  const result = await prisma.salesItem.createMany({
    data: [...missing.entries()].map(([code, name]) => ({ organizationId: auth.organization.id, code, name, categoryId: null, defaultPrice: 0n })),
    skipDuplicates: true,
  });
  await prisma.auditLog.create({
    data: {
      organizationId: auth.organization.id,
      userId: auth.user.id,
      moduleKey: "sales",
      entityName: "SalesItem",
      actionKey: "sync_historical_items",
      changes: { createdCount: result.count },
    },
  });
  return NextResponse.json({ created: result.count, message: `${result.count.toLocaleString("fa-IR")} قلم از فروش‌های قبلی به فهرست اقلام اضافه شد.` });
}
