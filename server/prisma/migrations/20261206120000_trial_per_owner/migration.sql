-- One free trial per owner: remember when a user started theirs.
ALTER TABLE "users" ADD COLUMN "trialUsedAt" TIMESTAMP(3);

-- Trials started before this column existed count for whoever created the
-- business.
UPDATE "users" AS u
SET "trialUsedAt" = t."firstTrial"
FROM (
  SELECT c."createdById" AS "userId", MIN(s."createdAt") AS "firstTrial"
  FROM "subscriptions" s
  JOIN "companies" c ON c."id" = s."companyId"
  WHERE s."trialEndsAt" IS NOT NULL AND c."createdById" IS NOT NULL
  GROUP BY c."createdById"
) AS t
WHERE u."id" = t."userId";
