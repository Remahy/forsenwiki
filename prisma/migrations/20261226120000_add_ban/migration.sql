-- CreateTable
CREATE TABLE "Ban" (
    "twitchId" TEXT NOT NULL,
    "bannedById" TEXT,
    "reason" TEXT,
    "createdTimestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ban_pkey" PRIMARY KEY ("twitchId")
);

-- AddForeignKey
ALTER TABLE "Ban" ADD CONSTRAINT "Ban_bannedById_fkey" FOREIGN KEY ("bannedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: every blocked user.
INSERT INTO "Ban" ("twitchId")
SELECT DISTINCT "Account"."providerAccountId"
FROM "Permission"
JOIN "Account" ON "Account"."userId" = "Permission"."userId" AND "Account"."provider" = 'twitch'
WHERE "Permission"."type" = 'BLOCKED';

-- Blocked users who deleted their account have no Twitch ID left. Their block is dropped below, so it is written to the Postgres log.
DO $$
DECLARE
    blocked RECORD;
BEGIN
    FOR blocked IN
        SELECT DISTINCT "Permission"."userId"
        FROM "Permission"
        WHERE "Permission"."type" = 'BLOCKED' AND NOT EXISTS (
            SELECT 1 FROM "Account"
            WHERE "Account"."userId" = "Permission"."userId" AND "Account"."provider" = 'twitch'
        )
    LOOP
        RAISE WARNING 'Blocked user % has no Twitch account, their block was not moved to "Ban".', blocked."userId";
    END LOOP;
END $$;

DELETE FROM "Permission" WHERE "type" = 'BLOCKED';

-- AlterEnum
CREATE TYPE "Permissions_new" AS ENUM ('MODERATE');
ALTER TABLE "Permission" ALTER COLUMN "type" TYPE "Permissions_new" USING ("type"::text::"Permissions_new");
DROP TYPE "Permissions";
ALTER TYPE "Permissions_new" RENAME TO "Permissions";
