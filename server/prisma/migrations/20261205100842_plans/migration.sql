-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "plans" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "monthlyPriceCents" INTEGER NOT NULL,
    "yearlyPriceCents" INTEGER,
    "trialDays" INTEGER NOT NULL DEFAULT 0,
    "limits" JSONB NOT NULL DEFAULT '{}',
    "status" "PlanStatus" NOT NULL DEFAULT 'ACTIVE',
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "highlighted" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plans_key_key" ON "plans"("key");

-- CreateIndex
CREATE INDEX "plans_status_isPublic_sortOrder_idx" ON "plans"("status", "isPublic", "sortOrder");

-- CreateIndex
CREATE INDEX "plans_createdById_idx" ON "plans"("createdById");

-- AddForeignKey
ALTER TABLE "plans" ADD CONSTRAINT "plans_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The three launch plans. Prices in USD cents; limits use the keys in plan.limits.js.
INSERT INTO "plans" ("id", "key", "name", "description", "monthlyPriceCents", "yearlyPriceCents", "trialDays", "limits", "sortOrder", "highlighted", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'starter', 'Starter', 'For a single shop, bar or restaurant.', 1000, 10000, 30,
   '{"establishments":1,"members":25,"posDevices":1,"products":500,"customers":500,"orders":true,"expenses":true,"secondaryCurrencies":true,"reportExports":false,"suppliersPurchases":false,"loyalty":false,"hotelReservations":false,"stockTransfers":false,"customPermissions":false,"mobileMoneyIntegration":false}',
   10, false, now()),
  (gen_random_uuid()::text, 'business', 'Business', 'For a busy location with a bigger team.', 2500, 25000, 30,
   '{"establishments":1,"members":50,"posDevices":3,"products":5000,"customers":5000,"orders":true,"expenses":true,"secondaryCurrencies":true,"reportExports":true,"suppliersPurchases":true,"loyalty":true,"hotelReservations":true,"stockTransfers":false,"customPermissions":false,"mobileMoneyIntegration":true}',
   20, true, now()),
  (gen_random_uuid()::text, 'premium', 'Premium', 'For businesses with several locations.', 5000, 50000, 30,
   '{"establishments":3,"members":null,"posDevices":10,"products":null,"customers":null,"orders":true,"expenses":true,"secondaryCurrencies":true,"reportExports":true,"suppliersPurchases":true,"loyalty":true,"hotelReservations":true,"stockTransfers":true,"customPermissions":true,"mobileMoneyIntegration":true}',
   30, false, now())
ON CONFLICT ("key") DO NOTHING;