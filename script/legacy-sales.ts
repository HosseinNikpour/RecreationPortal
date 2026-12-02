import { Prisma, PrismaClient } from "@prisma/client";

type LegacyReport = {
  id: number;
  saleDate: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type LegacyItem = {
  id: number;
  reportId: number;
  menuItemId: number;
  qty: string | number | bigint;
  unitPrice: string | number | bigint;
  discount: string | number | bigint | null;
  totalPrice: string | number | bigint;
  code: string | null;
  title: string;
  type: string | null;
};

type ConvertedDetail = {
  salesItemId: string | null;
  itemCodeSnapshot: string;
  itemNameSnapshot: string;
  unitPrice: bigint;
  quantity: bigint;
  grossAmount: bigint;
  discountAmount: bigint;
  netAmount: bigint;
  sortOrder: number;
};

type ConvertedReport = {
  report: LegacyReport;
  details: ConvertedDetail[];
  totalRows: number;
  totalQuantity: bigint;
  grossAmount: bigint;
  dailyDiscountAmount: bigint;
  totalDiscountAmount: bigint;
  finalAmount: bigint;
};

const sourceUrl = process.env.SOURCE_DATABASE_URL;
const targetOrganizationId = process.env.TARGET_ORGANIZATION_ID;
const importerUserId = process.env.IMPORT_CREATED_BY_USER_ID;
const commit = process.argv.includes("--commit");

if (!sourceUrl) throw new Error("متغیر SOURCE_DATABASE_URL در فایل .env تنظیم نشده است.");
if (!targetOrganizationId) throw new Error("متغیر TARGET_ORGANIZATION_ID در فایل .env تنظیم نشده است.");
if (!importerUserId) throw new Error("متغیر IMPORT_CREATED_BY_USER_ID در فایل .env تنظیم نشده است.");

const source = new PrismaClient({
  datasources: { db: { url: sourceUrl } },
});
const target = new PrismaClient();

function toBigInt(value: string | number | bigint | null | undefined): bigint {
  if (value === null || value === undefined || value === "") return 0n;
  return BigInt(value);
}

function abs(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function rowAmount(row: LegacyItem): bigint {
  const total = toBigInt(row.totalPrice);
  if (total !== 0n) return total;
  return toBigInt(row.unitPrice) * toBigInt(row.qty);
}

/**
 * در سیستم قدیمی تخفیف به شکل ردیف منفی ثبت می‌شد.
 * هیچ‌وقت از فیلد discount خود ردیف برای محاسبه تخفیف استفاده نمی‌کنیم.
 */
function isDiscountRow(row: LegacyItem): boolean {
  return (
    toBigInt(row.qty) < 0n ||
    toBigInt(row.unitPrice) < 0n ||
    rowAmount(row) < 0n
  );
}

function discountValue(row: LegacyItem): bigint {
  return abs(rowAmount(row));
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

async function main() {
  console.log(commit ? "\n*** حالت انتقال واقعی فعال است ***" : "\n*** اجرای آزمایشی؛ هیچ اطلاعاتی ذخیره نمی‌شود ***");

  const [organization, importer] = await Promise.all([
    target.organization.findUnique({ where: { id: targetOrganizationId } }),
    target.user.findUnique({ where: { id: importerUserId } }),
  ]);

  if (!organization) throw new Error(`مجموعه مقصد با شناسه ${targetOrganizationId} پیدا نشد.`);
  if (!importer) throw new Error(`کاربر ثبت‌کننده با شناسه ${importerUserId} پیدا نشد.`);

  console.log(`مجموعه مقصد: ${organization.name}`);
  console.log(`کاربر ثبت‌کننده: ${importer.firstName} ${importer.lastName}`);

  const reports = await source.$queryRaw<LegacyReport[]>(Prisma.sql`
    SELECT
      "id",
      to_char("date"::date, 'YYYY-MM-DD') AS "saleDate",
      "description",
      "createdAt",
      "updatedAt"
    FROM "DailyReport"
    ORDER BY "date" ASC, "id" ASC
  `);

  const legacyItems = await source.$queryRaw<LegacyItem[]>(Prisma.sql`
    SELECT
      si."id",
      si."reportId",
      si."menuItemId",
      si."qty",
      si."unitPrice",
      si."discount",
      si."totalPrice",
      mi."code",
      mi."title",
      mi."type"::text AS "type"
    FROM "DailySaleItem" si
    INNER JOIN "MenuItem" mi ON mi."id" = si."menuItemId"
    ORDER BY si."reportId" ASC, si."id" ASC
  `);

  const itemsByReport = new Map<number, LegacyItem[]>();
  for (const item of legacyItems) {
    const rows = itemsByReport.get(item.reportId) ?? [];
    rows.push(item);
    itemsByReport.set(item.reportId, rows);
  }

  const targetItems = await target.salesItem.findMany({
    where: { organizationId: targetOrganizationId },
    select: { id: true, code: true },
  });
  const targetItemByCode = new Map(targetItems.map((item) => [item.code.trim(), item.id]));

  const converted: ConvertedReport[] = reports.map((report) => {
    const rows = itemsByReport.get(report.id) ?? [];
    const saleRows = rows.filter((row) => !isDiscountRow(row));
    const discountRows = rows.filter(isDiscountRow);

    let grossAmount = 0n;
    let totalQuantity = 0n;

    const details: ConvertedDetail[] = saleRows.map((row, index) => {
      const quantity = abs(toBigInt(row.qty));
      const unitPrice = abs(toBigInt(row.unitPrice));
      const rawAmount = rowAmount(row);
      const gross = abs(rawAmount);

      if (quantity === 0n && gross > 0n) {
        throw new Error(`گزارش ${report.id}، ردیف ${row.id}: مبلغ فروش وجود دارد ولی تعداد صفر است.`);
      }

      grossAmount += gross;
      totalQuantity += quantity;

      const code = row.code?.trim() || `OLD-${row.menuItemId}`;
      return {
        salesItemId: targetItemByCode.get(code) ?? null,
        itemCodeSnapshot: code,
        itemNameSnapshot: row.title,
        unitPrice,
        quantity,
        grossAmount: gross,
        discountAmount: 0n,
        netAmount: gross,
        sortOrder: index,
      };
    });

    // تخفیف روزانه فقط از مجموع قدرمطلق ردیف‌های منفی قدیمی به دست می‌آید.
    const dailyDiscountAmount = discountRows.reduce(
      (sum, row) => sum + discountValue(row),
      0n,
    );

    if (dailyDiscountAmount > grossAmount) {
      throw new Error(
        `گزارش ${report.id} (${report.saleDate}): تخفیف ${dailyDiscountAmount} از فروش ناخالص ${grossAmount} بیشتر است.`,
      );
    }

    // فروش خالص فقط از داده‌های ردیف‌ها محاسبه می‌شود؛
    // totalSales و totalDiscount سیستم قدیمی عمداً خوانده یا استفاده نمی‌شوند.
    const finalAmount = grossAmount - dailyDiscountAmount;

    return {
      report,
      details,
      totalRows: details.length,
      totalQuantity,
      grossAmount,
      dailyDiscountAmount,
      totalDiscountAmount: dailyDiscountAmount,
      finalAmount,
    };
  });

  const existingDates = await target.dailySale.findMany({
    where: {
      organizationId: targetOrganizationId,
      saleDate: { in: converted.map((entry) => dateOnly(entry.report.saleDate)) },
    },
    select: { saleDate: true },
  });
  const existingDateSet = new Set(
    existingDates.map((entry) => entry.saleDate.toISOString().slice(0, 10)),
  );

  const skipped = converted.filter((entry) =>
    existingDateSet.has(entry.report.saleDate),
  );
  const pending = converted.filter((entry) =>
    !existingDateSet.has(entry.report.saleDate),
  );

  const sum = (values: bigint[]) => values.reduce((a, b) => a + b, 0n);
  console.log("\n========== گزارش انتقال فروش قدیمی ==========");
  console.log(`گزارش‌های قدیمی: ${reports.length}`);
  console.log(`ردیف‌های فروش قابل انتقال: ${pending.reduce((n, x) => n + x.details.length, 0)}`);
  console.log(`ردیف‌های تخفیف تبدیل‌شده به تخفیف روزانه: ${
    reports.reduce((n, report) => n + (itemsByReport.get(report.id) ?? []).filter(isDiscountRow).length, 0)
  }`);
  console.log(`تاریخ‌های از قبل موجود در مقصد و قابل رد شدن: ${skipped.length}`);
  console.log(`گزارش‌های جدید برای انتقال: ${pending.length}`);
  console.log(`جمع فروش ناخالص: ${sum(pending.map((x) => x.grossAmount)).toString()}`);
  console.log(`جمع تخفیف روزانه: ${sum(pending.map((x) => x.dailyDiscountAmount)).toString()}`);
  console.log(`جمع فروش خالص محاسبه‌شده: ${sum(pending.map((x) => x.finalAmount)).toString()}`);

  console.log("\nنمونه محاسبات (حداکثر ۱۰ روز):");
  for (const entry of pending.slice(0, 10)) {
    console.log(
      `${entry.report.saleDate} | ردیف فروش: ${entry.totalRows} | ناخالص: ${entry.grossAmount} | تخفیف: ${entry.dailyDiscountAmount} | خالص: ${entry.finalAmount}`,
    );
  }

  if (!commit) {
    console.log("\nاجرای آزمایشی تمام شد. برای انتقال واقعی، پس از بررسی خروجی، دستور زیر را اجرا کنید:");
    console.log("npx tsx .\\script\\legacy-sales.ts --commit");
    return;
  }

  let imported = 0;
  for (const entry of pending) {
    await target.$transaction(async (tx) => {
      const dailySale = await tx.dailySale.create({
        data: {
          organizationId: targetOrganizationId!,
          saleDate: dateOnly(entry.report.saleDate),
          totalRows: entry.totalRows,
          totalQuantity: entry.totalQuantity,
          grossAmount: entry.grossAmount,
          detailDiscountAmount: 0n,
          dailyDiscountAmount: entry.dailyDiscountAmount,
          totalDiscountAmount: entry.totalDiscountAmount,
          finalAmount: entry.finalAmount,
          status: "SAVED",
          notes: entry.report.description
            ? `${entry.report.description}\nانتقال از سیستم قدیمی؛ شناسه گزارش: ${entry.report.id}`
            : `انتقال از سیستم قدیمی؛ شناسه گزارش: ${entry.report.id}`,
          createdById: importerUserId!,
          updatedById: importerUserId!,
        },
      });

      if (entry.details.length > 0) {
        await tx.dailySaleDetail.createMany({
          data: entry.details.map((detail) => ({
            dailySaleId: dailySale.id,
            salesItemId: detail.salesItemId,
            itemCodeSnapshot: detail.itemCodeSnapshot,
            itemNameSnapshot: detail.itemNameSnapshot,
            unitPrice: detail.unitPrice,
            quantity: detail.quantity,
            grossAmount: detail.grossAmount,
            discountAmount: 0n,
            netAmount: detail.netAmount,
            sortOrder: detail.sortOrder,
          })),
        });
      }
    });

    imported++;
    console.log(`انتقال شد: ${entry.report.saleDate} (${imported}/${pending.length})`);
  }

  console.log(`\nانتقال تمام شد. ${imported} گزارش روزانه منتقل شد.`);
}

main()
  .catch((error) => {
    console.error("\nخطا در انتقال اطلاعات:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all([source.$disconnect(), target.$disconnect()]);
  });
