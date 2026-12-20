-- AlterTable
ALTER TABLE "YPost" ADD COLUMN     "contentId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "YPost_contentId_key" ON "YPost"("contentId");

-- AddForeignKey
ALTER TABLE "YPost" ADD CONSTRAINT "YPost_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "Content"("id") ON DELETE CASCADE ON UPDATE CASCADE;
