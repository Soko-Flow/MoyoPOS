-- CreateEnum
CREATE TYPE "SecurityEventLevel" AS ENUM ('INFO', 'WARN', 'CRITICAL');

-- CreateEnum
CREATE TYPE "SecurityEventOutcome" AS ENUM ('SUCCESS', 'FAILURE');

-- AlterEnum
ALTER TYPE "EmailChallengePurpose" ADD VALUE 'REAUTHENTICATION';

-- AlterEnum
ALTER TYPE "WebAuthnChallengePurpose" ADD VALUE 'REAUTHENTICATION';

-- AlterTable
ALTER TABLE "auth_sessions" ADD COLUMN     "authenticatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "security_events" (
    "id" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "level" "SecurityEventLevel" NOT NULL,
    "outcome" "SecurityEventOutcome" NOT NULL,
    "userId" TEXT,
    "actorUserId" TEXT,
    "sessionId" TEXT,
    "subjectHash" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "country" TEXT,
    "city" TEXT,
    "requestId" TEXT,
    "targetType" TEXT,
    "targetId" TEXT,
    "metadata" JSONB,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_approvals" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "summary" JSONB NOT NULL,
    "challenge" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "approvedAt" TIMESTAMP(3),
    "approvedWith" TEXT,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "action_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "security_events_userId_occurredAt_idx" ON "security_events"("userId", "occurredAt");

-- CreateIndex
CREATE INDEX "security_events_event_occurredAt_idx" ON "security_events"("event", "occurredAt");

-- CreateIndex
CREATE INDEX "security_events_subjectHash_occurredAt_idx" ON "security_events"("subjectHash", "occurredAt");

-- CreateIndex
CREATE INDEX "security_events_occurredAt_idx" ON "security_events"("occurredAt");

-- CreateIndex
CREATE INDEX "action_approvals_userId_idx" ON "action_approvals"("userId");

-- CreateIndex
CREATE INDEX "action_approvals_expiresAt_idx" ON "action_approvals"("expiresAt");

-- AddForeignKey
ALTER TABLE "action_approvals" ADD CONSTRAINT "action_approvals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Existing sessions last proved the user when they were created
UPDATE "auth_sessions" SET "authenticatedAt" = "createdAt";

-- security_events is append-only. UPDATE and TRUNCATE always fail; DELETE
-- only works for rows older than 90 days (the retention job's floor).
CREATE FUNCTION "security_events_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND OLD."occurredAt" < (now() AT TIME ZONE 'UTC') - INTERVAL '90 days' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'security_events is append-only (% refused)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "security_events_no_change"
BEFORE UPDATE OR DELETE ON "security_events"
FOR EACH ROW EXECUTE FUNCTION "security_events_append_only"();

CREATE TRIGGER "security_events_no_truncate"
BEFORE TRUNCATE ON "security_events"
FOR EACH STATEMENT EXECUTE FUNCTION "security_events_append_only"();
