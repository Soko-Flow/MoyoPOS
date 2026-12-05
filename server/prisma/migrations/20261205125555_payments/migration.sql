-- CreateEnum
CREATE TYPE "PawapayEnvironment" AS ENUM ('SANDBOX', 'PRODUCTION');

-- CreateEnum
CREATE TYPE "PaymentAccountStatus" AS ENUM ('ACTIVE', 'FAILING');

-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('DEPOSIT', 'PAYOUT', 'REFUND');

-- CreateEnum
CREATE TYPE "PaymentPurpose" AS ENUM ('SUBSCRIPTION', 'SALE');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('CREATED', 'ACCEPTED', 'ENQUEUED', 'PROCESSING', 'IN_RECONCILIATION', 'COMPLETED', 'FAILED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PaymentEventSource" AS ENUM ('INITIATION', 'CALLBACK', 'STATUS_CHECK');

-- CreateTable
CREATE TABLE "pawapay_accounts" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "environment" "PawapayEnvironment" NOT NULL,
    "apiTokenBox" TEXT NOT NULL,
    "tokenHint" TEXT NOT NULL,
    "signingKeyId" TEXT NOT NULL,
    "signingKeyBox" TEXT NOT NULL,
    "publicKey" TEXT NOT NULL,
    "signRequests" BOOLEAN NOT NULL DEFAULT false,
    "status" "PaymentAccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "configuration" JSONB,
    "lastCheckedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "connectedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT,

    CONSTRAINT "pawapay_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "kind" "PaymentKind" NOT NULL,
    "purpose" "PaymentPurpose" NOT NULL,
    "environment" "PawapayEnvironment" NOT NULL,
    "onPlatformAccount" BOOLEAN NOT NULL,
    "companyId" TEXT,
    "pawapayAccountId" TEXT,
    "refundOfId" TEXT,
    "referenceType" TEXT,
    "referenceId" TEXT,
    "idempotencyKey" TEXT,
    "amountMinor" BIGINT NOT NULL,
    "currency" "Currency" NOT NULL,
    "country" TEXT,
    "provider" TEXT,
    "phoneNumber" TEXT,
    "customerMessage" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
    "failureCode" TEXT,
    "failureMessage" TEXT,
    "providerTransactionId" TEXT,
    "initiatedById" TEXT,
    "submittedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "nextCheckAt" TIMESTAMP(3),
    "checkCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "source" "PaymentEventSource" NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "failureCode" TEXT,
    "payload" JSONB,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_ledger_entries" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "kind" "PaymentKind" NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" "Currency" NOT NULL,
    "country" TEXT,
    "provider" TEXT,
    "environment" "PawapayEnvironment" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pawapay_accounts_companyId_key" ON "pawapay_accounts"("companyId");

-- CreateIndex
CREATE INDEX "pawapay_accounts_connectedById_idx" ON "pawapay_accounts"("connectedById");

-- CreateIndex
CREATE INDEX "payments_companyId_createdAt_idx" ON "payments"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "payments_pawapayAccountId_status_idx" ON "payments"("pawapayAccountId", "status");

-- CreateIndex
CREATE INDEX "payments_refundOfId_idx" ON "payments"("refundOfId");

-- CreateIndex
CREATE INDEX "payments_initiatedById_idx" ON "payments"("initiatedById");

-- CreateIndex
CREATE INDEX "payments_referenceType_referenceId_idx" ON "payments"("referenceType", "referenceId");

-- CreateIndex
CREATE INDEX "payments_status_nextCheckAt_idx" ON "payments"("status", "nextCheckAt");

-- CreateIndex
CREATE INDEX "payments_status_settledAt_idx" ON "payments"("status", "settledAt");

-- CreateIndex
CREATE UNIQUE INDEX "payments_companyId_idempotencyKey_key" ON "payments"("companyId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "payment_events_paymentId_occurredAt_idx" ON "payment_events"("paymentId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "platform_ledger_entries_paymentId_key" ON "platform_ledger_entries"("paymentId");

-- CreateIndex
CREATE INDEX "platform_ledger_entries_environment_currency_occurredAt_idx" ON "platform_ledger_entries"("environment", "currency", "occurredAt");

-- AddForeignKey
ALTER TABLE "pawapay_accounts" ADD CONSTRAINT "pawapay_accounts_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pawapay_accounts" ADD CONSTRAINT "pawapay_accounts_connectedById_fkey" FOREIGN KEY ("connectedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pawapay_accounts" ADD CONSTRAINT "pawapay_accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_pawapayAccountId_fkey" FOREIGN KEY ("pawapayAccountId") REFERENCES "pawapay_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_refundOfId_fkey" FOREIGN KEY ("refundOfId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_ledger_entries" ADD CONSTRAINT "platform_ledger_entries_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The platform ledger is append-only.
CREATE FUNCTION platform_ledger_entries_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'platform_ledger_entries is append-only';
END;
$$;

CREATE TRIGGER platform_ledger_entries_no_change
  BEFORE UPDATE OR DELETE ON platform_ledger_entries
  FOR EACH ROW EXECUTE FUNCTION platform_ledger_entries_append_only();

CREATE TRIGGER platform_ledger_entries_no_truncate
  BEFORE TRUNCATE ON platform_ledger_entries
  FOR EACH STATEMENT EXECUTE FUNCTION platform_ledger_entries_append_only();