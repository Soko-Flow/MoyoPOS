-- AlterTable
ALTER TABLE "user_mfa_methods" ADD COLUMN     "lastUsedStep" INTEGER;

-- CreateTable
CREATE TABLE "mfa_logins" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "authMethod" "SessionAuthMethod" NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_logins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mfa_logins_tokenHash_key" ON "mfa_logins"("tokenHash");

-- CreateIndex
CREATE INDEX "mfa_logins_userId_idx" ON "mfa_logins"("userId");

-- CreateIndex
CREATE INDEX "mfa_logins_expiresAt_idx" ON "mfa_logins"("expiresAt");

-- AddForeignKey
ALTER TABLE "mfa_logins" ADD CONSTRAINT "mfa_logins_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
