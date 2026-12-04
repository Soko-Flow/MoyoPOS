-- CreateEnum
CREATE TYPE "OwnershipTransferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED');

-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "secondaryCurrencies" "Currency"[] DEFAULT ARRAY[]::"Currency"[];

-- CreateTable
CREATE TABLE "ownership_transfers" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "previousOwnerRole" TEXT,
    "status" "OwnershipTransferStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ownership_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ownership_transfers_companyId_status_idx" ON "ownership_transfers"("companyId", "status");

-- CreateIndex
CREATE INDEX "ownership_transfers_fromUserId_idx" ON "ownership_transfers"("fromUserId");

-- CreateIndex
CREATE INDEX "ownership_transfers_toUserId_idx" ON "ownership_transfers"("toUserId");

-- CreateIndex
CREATE INDEX "ownership_transfers_expiresAt_idx" ON "ownership_transfers"("expiresAt");
