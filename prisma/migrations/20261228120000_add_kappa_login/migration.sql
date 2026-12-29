-- AlterTable
ALTER TABLE "Account" ADD COLUMN     "linkedAt" TIMESTAMP(3),
ADD COLUMN     "twitchId" TEXT;

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "idToken" TEXT,
ADD COLUMN     "kappaSessionId" TEXT;

-- CreateIndex
CREATE INDEX "Session_kappaSessionId_idx" ON "Session"("kappaSessionId");
