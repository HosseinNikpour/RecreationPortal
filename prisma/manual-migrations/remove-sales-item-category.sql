-- Run this once in the PostgreSQL SQL editor BEFORE `npx prisma db push`.
-- It transfers existing global category assignments into organization-specific
-- SalesReportCategory rows, then removes the obsolete global lookup group.
BEGIN;

INSERT INTO "SalesReportCategory" (
  "id", "organizationId", "name", "sortOrder", "isActive", "createdAt", "updatedAt"
)
SELECT
  'legacy_' || md5(org."id" || ':' || item."id"),
  org."id",
  item."value",
  item."sortOrder",
  TRUE,
  NOW(),
  NOW()
FROM "Organization" org
CROSS JOIN "LookupGroup" grp
JOIN "LookupItem" item ON item."groupId" = grp."id"
WHERE grp."key" = 'SALES_ITEM_CATEGORY'
ON CONFLICT ("organizationId", "name") DO NOTHING;

WITH legacy_map AS (
  SELECT item."id" AS "legacyItemId", org."id" AS "organizationId", report."id" AS "reportCategoryId"
  FROM "Organization" org
  CROSS JOIN "LookupGroup" grp
  JOIN "LookupItem" item ON item."groupId" = grp."id"
  JOIN "SalesReportCategory" report
    ON report."organizationId" = org."id" AND report."name" = item."value"
  WHERE grp."key" = 'SALES_ITEM_CATEGORY'
)
UPDATE "SalesItem" sales
SET "reportCategoryId" = legacy_map."reportCategoryId"
FROM legacy_map
WHERE sales."organizationId" = legacy_map."organizationId"
  AND sales."categoryId" = legacy_map."legacyItemId"
  AND sales."reportCategoryId" IS NULL;

DELETE FROM "LookupGroup" WHERE "key" = 'SALES_ITEM_CATEGORY';

COMMIT;
