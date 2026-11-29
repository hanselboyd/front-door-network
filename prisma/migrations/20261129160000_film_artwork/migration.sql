CREATE TABLE "FilmArtwork" (
  "id" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "bytes" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FilmArtwork_pkey" PRIMARY KEY ("id")
);
