-- AlterTable
ALTER TABLE "security_events" ADD COLUMN     "deviceId" TEXT,
ADD COLUMN     "deviceName" TEXT,
ADD COLUMN     "hash" TEXT,
ADD COLUMN     "prevHash" TEXT,
ADD COLUMN     "seq" BIGSERIAL NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "security_events_seq_key" ON "security_events"("seq");

-- CreateIndex
CREATE INDEX "security_events_actorUserId_occurredAt_idx" ON "security_events"("actorUserId", "occurredAt");


-- Hash chain. Each row's hash covers the previous row's hash and every
-- column, so editing or removing a row in the middle breaks the chain.
CREATE FUNCTION "security_event_hash"(prev TEXT, e "security_events")
RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(
    prev, e."seq", e."id", e."event", e."level"::text, e."outcome"::text,
    e."userId", e."actorUserId", e."sessionId", e."deviceId", e."deviceName",
    e."subjectHash", e."ipAddress", e."userAgent", e."country", e."city",
    e."requestId", e."targetType", e."targetId", e."metadata", e."occurredAt"
  )::text, 'UTF8')), 'hex')
$$;

-- Inserts take a transaction-level advisory lock, so rows are chained one at
-- a time and `seq` follows the chain order.
CREATE FUNCTION "security_events_chain"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  prev TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('security_events_chain'));
  NEW."seq" := nextval(pg_get_serial_sequence('security_events', 'seq'));
  SELECT "hash" INTO prev FROM "security_events" ORDER BY "seq" DESC LIMIT 1;
  NEW."prevHash" := prev;
  NEW."hash" := "security_event_hash"(prev, NEW);
  RETURN NEW;
END;
$$;

-- Chain the rows that already exist, oldest first
ALTER TABLE "security_events" DISABLE TRIGGER "security_events_no_change";
DO $$
DECLARE
  r RECORD;
  prev TEXT := NULL;
BEGIN
  FOR r IN SELECT "id" FROM "security_events" ORDER BY "occurredAt", "seq" LOOP
    UPDATE "security_events"
    SET "seq" = nextval(pg_get_serial_sequence('security_events', 'seq')),
        "prevHash" = prev
    WHERE "id" = r."id";
    SELECT "security_event_hash"(prev, e) INTO prev
    FROM "security_events" e WHERE e."id" = r."id";
    UPDATE "security_events" SET "hash" = prev WHERE "id" = r."id";
  END LOOP;
END;
$$;
ALTER TABLE "security_events" ENABLE TRIGGER "security_events_no_change";

CREATE TRIGGER "security_events_chain"
BEFORE INSERT ON "security_events"
FOR EACH ROW EXECUTE FUNCTION "security_events_chain"();

-- The built-in system administrator role
INSERT INTO "roles" ("id", "key", "name", "type", "isBuiltIn")
VALUES (gen_random_uuid()::text, 'SYSTEM_ADMIN', 'System administrator', 'SYSTEM', true)
ON CONFLICT ("key") DO NOTHING;
