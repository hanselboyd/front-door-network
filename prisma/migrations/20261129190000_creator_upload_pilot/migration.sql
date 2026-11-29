ALTER TABLE "Submission" ADD COLUMN "reviewVideoId" TEXT, ADD COLUMN "posterArtworkId" TEXT, ADD COLUMN "landscapeArtworkId" TEXT;
CREATE UNIQUE INDEX "Submission_reviewVideoId_key" ON "Submission"("reviewVideoId");
CREATE TABLE "CreatorUpload" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "videoId" TEXT,
  "posterId" TEXT,
  "landscapeId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  CONSTRAINT "CreatorUpload_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CreatorUpload_videoId_key" ON "CreatorUpload"("videoId");
CREATE INDEX "CreatorUpload_accountId_createdAt_idx" ON "CreatorUpload"("accountId","createdAt");
CREATE INDEX "CreatorUpload_createdAt_idx" ON "CreatorUpload"("createdAt");
