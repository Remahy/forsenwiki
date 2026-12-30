-- CreateTable
CREATE TABLE "BlockedFile" (
    "hash" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "blockedById" TEXT,
    "createdTimestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlockedFile_pkey" PRIMARY KEY ("hash")
);

-- AddForeignKey
ALTER TABLE "BlockedFile" ADD CONSTRAINT "BlockedFile_blockedById_fkey" FOREIGN KEY ("blockedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
