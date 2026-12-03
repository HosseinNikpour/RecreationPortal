import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSalesOrganization } from "@/lib/sales/access";

const MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
const DEFAULT_HOLIDAY_DAYS = [4, 5]; // Thursday and Friday are always holidays
type JalaliParts = { year: number; month: number; day: number };

type MonthlyDetail = {
  id: string;
  salesItemId: string | null;
  itemCodeSnapshot: string;
  itemNameSnapshot: string;
  quantity: bigint;
  netAmount: bigint;
  reportCategorySnapshot?: string | null;
  salesItem?: {
    id: string;
    reportCategory: { id: string; name: string } | null;
  } | null;
};

type MonthlySale = {
  id: string;
  saleDate: Date;
  finalAmount: bigint;
  totalQuantity: bigint;
  details: MonthlyDetail[];
};
function getJalaliParts(date: Date): JalaliParts {
  const parts = new Intl.DateTimeFormat("en-US-u-ca-persian", {
    year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC",
  }).formatToParts(date);
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    day: Number(parts.find((part) => part.type === "day")?.value),
  };
}
function getJalaliMonthRange(year: number, month: number) {
  const start = new Date(Date.UTC(year + 621, 0, 1));
  let first: Date | null = null;
  let after: Date | null = null;
  for (let offset = 0; offset < 800; offset += 1) {
    const date = new Date(start.getTime() + offset * 86_400_000);
    const parts = getJalaliParts(date);
    if (parts.year === year && parts.month === month) first ??= date;
    else if (first) { after = date; break; }
  }
  if (!first || !after) throw new Error("بازه ماه انتخاب‌شده معتبر نیست.");
  return { start: first, end: after };
}
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const asString = (value: bigint) => value.toString();

// Allocate the day's final net amount proportionally across its detail rows.
// This makes item/category net totals reconcile exactly to the saved daily net.
function allocateNetAmounts(details: { netAmount: bigint }[], dailyNet: bigint): bigint[] {
  const detailNetTotal = details.reduce((sum, detail) => sum + detail.netAmount, 0n);
  if (details.length === 0) return [];
  const useEqualWeights = detailNetTotal <= 0n;
  const denominator = useEqualWeights ? BigInt(details.length) : detailNetTotal;
  const allocations = details.map((detail, index) => {
    const weight = useEqualWeights ? 1n : detail.netAmount;
    const weighted = weight * dailyNet;
    return { index, amount: weighted / denominator, remainder: weighted % denominator };
  });
  let remaining = dailyNet - allocations.reduce((sum, item) => sum + item.amount, 0n);
  const byRemainder = [...allocations].sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  for (let index = 0; remaining > 0n; index += 1, remaining -= 1n) {
    byRemainder[index % byRemainder.length].amount += 1n;
  }
  return allocations.sort((a, b) => a.index - b.index).map((item) => item.amount);
}
export async function GET(request: Request) {
  const url = new URL(request.url);
  const organizationId = url.searchParams.get("organizationId");
  const year = Number(url.searchParams.get("year"));
  const month = Number(url.searchParams.get("month"));
  if (!Number.isInteger(year) || year < 1300 || year > 1600 || !Number.isInteger(month) || month < 1 || month > 12) {
    return NextResponse.json({ error: "سال یا ماه انتخاب‌شده معتبر نیست." }, { status: 400 });
  }
  const auth = await requireSalesOrganization(organizationId, "sales.daily_sales.view");
  if ("response" in auth) return auth.response;

  try {
    const currentRange = getJalaliMonthRange(year, month);
    const previousYear = month === 1 ? year - 1 : year;
    const previousMonth = month === 1 ? 12 : month - 1;
    const previousRange = getJalaliMonthRange(previousYear, previousMonth);
    const [holidayDates, sales, catalogItems, invoices] = await Promise.all([
      prisma.holidayDate.findMany({ where: { date: { gte: previousRange.start, lt: currentRange.end } }, select: { date: true } }),
      prisma.dailySale.findMany({
        where: { organizationId: auth.organization.id, status: "SAVED", saleDate: { gte: previousRange.start, lt: currentRange.end } },
        orderBy: { saleDate: "asc" },
        include: {
          details: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true, salesItemId: true, itemCodeSnapshot: true, itemNameSnapshot: true,
              quantity: true, netAmount: true,
              salesItem: { select: { id: true, reportCategory: { select: { id: true, name: true } } } },
            },
          },
        },
      }),
      prisma.salesItem.findMany({
        where: { organizationId: auth.organization.id },
        select: { id: true, code: true, reportCategory: { select: { id: true, name: true } } },
      }),
      prisma.invoice.findMany({
        where: { organizationId: auth.organization.id, invoiceDate: { gte: previousRange.start, lt: currentRange.end }, status: { not: "CANCELLED" } },
        include: { details: { orderBy: { sortOrder: "asc" }, include: { salesItem: { select: { id: true, reportCategory: { select: { id: true, name: true } } } } } } },
        orderBy: [{ invoiceDate: "asc" }, { createdAt: "asc" }],
      }),
    ]);

    // New POS invoices are authoritative for a date. Keep legacy daily sales only
    // for dates that have not yet been migrated to invoice-based entry.
    const invoiceDateKeys = new Set(invoices.map((invoice) => dateKey(invoice.invoiceDate)));
    const invoiceSales = new Map<string, any>();
    for (const invoice of invoices) {
      const key = dateKey(invoice.invoiceDate);
      const group = invoiceSales.get(key) || { id: `INVOICE-DAY-${key}`, saleDate: invoice.invoiceDate, finalAmount: 0n, totalQuantity: 0n, details: [] as any[] };
      group.finalAmount += invoice.finalAmount;
      const invoiceAllocatedNets = allocateNetAmounts(invoice.details, invoice.finalAmount);
      invoice.details.forEach((detail, detailIndex) => {
        group.totalQuantity += detail.quantity;
        group.details.push({
          id: detail.id, salesItemId: detail.salesItemId, itemCodeSnapshot: detail.itemCodeSnapshot,
          itemNameSnapshot: detail.itemNameSnapshot, quantity: detail.quantity, netAmount: invoiceAllocatedNets[detailIndex] ?? 0n,
          reportCategorySnapshot: detail.reportCategorySnapshot,
          salesItem: detail.salesItem,
        });
      });
      invoiceSales.set(key, group);
    }
    const combinedSales = [
      ...sales.filter((sale) => !invoiceDateKeys.has(dateKey(sale.saleDate))),
      ...invoiceSales.values(),
    ].sort((a, b) => a.saleDate.getTime() - b.saleDate.getTime());

    const holidayDateKeys = new Set(holidayDates.map((row) => dateKey(row.date)));
    const holidayWeekdays = DEFAULT_HOLIDAY_DAYS;
    const catalogByCode = new Map(catalogItems.map((item) => [item.code, item]));

    const buildMonth = (range: { start: Date; end: Date }) => {
      const rows = (combinedSales as MonthlySale[]).filter((sale) => sale.saleDate >= range.start && sale.saleDate < range.end);
      let net = 0n;
      let quantity = 0n;
      const daily = new Map<string, { date: string; day: number; weekday: number; net: bigint; quantity: bigint }>();
      const categories = new Map<string, { key: string; name: string; net: bigint; quantity: bigint; count: number }>();
      const items = new Map<string, { id: string; name: string; code: string; categoryKey: string; categoryName: string; net: bigint; quantity: bigint; count: number; daily: Map<string, { date: string; day: number; net: bigint; quantity: bigint }> }>();

      for (const sale of rows) {
        const key = dateKey(sale.saleDate);
        const saleNet = sale.finalAmount;
        const weekday = sale.saleDate.getUTCDay();
        daily.set(key, { date: key, day: getJalaliParts(sale.saleDate).day, weekday, net: saleNet, quantity: sale.totalQuantity });
        net += saleNet;
        quantity += sale.totalQuantity;

        const allocatedNets = allocateNetAmounts(sale.details, sale.finalAmount);
        sale.details.forEach((detail, detailIndex) => {
          const catalogItem = detail.salesItem || catalogByCode.get(detail.itemCodeSnapshot);
          const categoryKey = detail.reportCategorySnapshot ? `SNAPSHOT:${detail.reportCategorySnapshot}` : (catalogItem?.reportCategory?.id || "OTHER");
          const categoryName = detail.reportCategorySnapshot || catalogItem?.reportCategory?.name || "سایر اقلام";
          const allocatedNet = allocatedNets[detailIndex] ?? 0n;
          const category = categories.get(categoryKey) || { key: categoryKey, name: categoryName, net: 0n, quantity: 0n, count: 0 };
          category.net += allocatedNet;
          category.quantity += detail.quantity;
          category.count += 1;
          categories.set(categoryKey, category);

          const itemId = catalogItem?.id || detail.salesItemId || `${detail.itemCodeSnapshot}:${detail.itemNameSnapshot}`;
          const item = items.get(itemId) || {
            id: itemId, name: detail.itemNameSnapshot, code: detail.itemCodeSnapshot,
            categoryKey, categoryName, net: 0n, quantity: 0n, count: 0,
            daily: new Map<string, { date: string; day: number; net: bigint; quantity: bigint }>(),
          };
          item.net += allocatedNet;
          item.quantity += detail.quantity;
          item.count += 1;
          const itemDay = item.daily.get(key) || { date: key, day: getJalaliParts(sale.saleDate).day, net: 0n, quantity: 0n };
          itemDay.net += allocatedNet;
          itemDay.quantity += detail.quantity;
          item.daily.set(key, itemDay);
          items.set(itemId, item);
        });
        if (sale.details.length === 0 && sale.finalAmount > 0n) {
          const category = categories.get("OTHER") || { key: "OTHER", name: "سایر اقلام", net: 0n, quantity: 0n, count: 0 };
          category.net += sale.finalAmount;
          category.quantity += sale.totalQuantity;
          category.count += 1;
          categories.set("OTHER", category);
          const itemId = `${sale.id}:UNALLOCATED`;
          items.set(itemId, { id: itemId, name: "فروش بدون ریز اقلام", code: "—", categoryKey: "OTHER", categoryName: "سایر اقلام", net: sale.finalAmount, quantity: sale.totalQuantity, count: 1, daily: new Map([[key, { date: key, day: getJalaliParts(sale.saleDate).day, net: sale.finalAmount, quantity: sale.totalQuantity }]]) });
        }
      }

      const dailyRows: { date: string; day: number; weekday: number; net: bigint; quantity: bigint }[] = [];
      let normalNet = 0n, holidayNet = 0n;
      let normalDays = 0, holidayDays = 0;
      for (let cursor = range.start; cursor < range.end; cursor = new Date(cursor.getTime() + 86_400_000)) {
        const key = dateKey(cursor);
        const weekday = cursor.getUTCDay();
        const row = daily.get(key) || { date: key, day: getJalaliParts(cursor).day, weekday, net: 0n, quantity: 0n };
        dailyRows.push(row);
        const isHoliday = holidayWeekdays.includes(weekday) || holidayDateKeys.has(key);
        if (isHoliday) { holidayDays += 1; holidayNet += row.net; }
        else { normalDays += 1; normalNet += row.net; }
      }
      return {
        start: dateKey(range.start),
        end: dateKey(new Date(range.end.getTime() - 86_400_000)),
        net: asString(net), quantity: asString(quantity),
        normalAverage: asString(normalDays ? normalNet / BigInt(normalDays) : 0n),
        holidayAverage: asString(holidayDays ? holidayNet / BigInt(holidayDays) : 0n),
        normalDays, holidayDays,
        daily: dailyRows.map((row) => ({ date: row.date, day: row.day, weekday: row.weekday, isHoliday: holidayWeekdays.includes(row.weekday) || holidayDateKeys.has(row.date), net: asString(row.net), quantity: asString(row.quantity) })),
        categories: [...categories.values()].map((row) => ({ ...row, net: asString(row.net), quantity: asString(row.quantity) })).sort((a, b) => Number(BigInt(b.net) - BigInt(a.net))),
        items: [...items.values()].map((row) => ({ ...row, net: asString(row.net), quantity: asString(row.quantity), daily: [...row.daily.values()].sort((a, b) => a.date.localeCompare(b.date)).map((day) => ({ ...day, net: asString(day.net), quantity: asString(day.quantity) })) })).sort((a, b) => Number(BigInt(b.net) - BigInt(a.net))),
      };
    };

    return NextResponse.json({
      organization: { id: auth.organization.id, name: auth.organization.name },
      period: { year, month, monthName: MONTHS[month - 1], previousYear, previousMonth, previousMonthName: MONTHS[previousMonth - 1] },
      holidayWeekdays,
      canManageHolidays: auth.user.isSystemAdmin,
      current: buildMonth(currentRange),
      previous: buildMonth(previousRange),
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "محاسبه گزارش انجام نشد." }, { status: 500 });
  }
}
