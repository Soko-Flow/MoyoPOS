-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "invoicePrefix" TEXT,
ADD COLUMN     "invoiceSeq" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "subscription_invoices" ADD COLUMN     "number" TEXT;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "customerEmail" TEXT,
ADD COLUMN     "customerName" TEXT,
ADD COLUMN     "receiptNumber" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "companies_invoicePrefix_key" ON "companies"("invoicePrefix");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_invoices_number_key" ON "subscription_invoices"("number");

-- CreateIndex
CREATE UNIQUE INDEX "payments_receiptNumber_key" ON "payments"("receiptNumber");
