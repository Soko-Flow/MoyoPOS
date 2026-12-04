-- CreateEnum
CREATE TYPE "MarketingStatus" AS ENUM ('SUBSCRIBED', 'UNSUBSCRIBED');

-- CreateEnum
CREATE TYPE "MarketingConsentSource" AS ENUM ('SIGNUP', 'SETTINGS', 'UNSUBSCRIBE_LINK', 'COMPLAINT', 'ADMIN');

-- CreateEnum
CREATE TYPE "EmailSuppressionReason" AS ENUM ('HARD_BOUNCE', 'COMPLAINT', 'MANUAL');

-- CreateTable
CREATE TABLE "marketing_consents" (
    "userId" TEXT NOT NULL,
    "status" "MarketingStatus" NOT NULL,
    "source" "MarketingConsentSource" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "marketing_consents_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "marketing_consent_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emailHash" TEXT NOT NULL,
    "status" "MarketingStatus" NOT NULL,
    "source" "MarketingConsentSource" NOT NULL,
    "wording" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketing_consent_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_suppressions" (
    "emailHash" TEXT NOT NULL,
    "reason" "EmailSuppressionReason" NOT NULL,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_suppressions_pkey" PRIMARY KEY ("emailHash")
);

-- CreateIndex
CREATE INDEX "marketing_consents_status_idx" ON "marketing_consents"("status");

-- CreateIndex
CREATE INDEX "marketing_consent_events_userId_occurredAt_idx" ON "marketing_consent_events"("userId", "occurredAt");

-- CreateIndex
CREATE INDEX "marketing_consent_events_emailHash_idx" ON "marketing_consent_events"("emailHash");

-- AddForeignKey
ALTER TABLE "marketing_consents" ADD CONSTRAINT "marketing_consents_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
