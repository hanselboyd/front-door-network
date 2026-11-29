CREATE TABLE "FilmLike" (
  "filmId" TEXT NOT NULL,
  "viewerHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FilmLike_pkey" PRIMARY KEY ("filmId","viewerHash")
);
CREATE INDEX "FilmLike_viewerHash_idx" ON "FilmLike"("viewerHash");
ALTER TABLE "FilmLike" ADD CONSTRAINT "FilmLike_filmId_fkey" FOREIGN KEY ("filmId") REFERENCES "Film"("id") ON DELETE CASCADE ON UPDATE CASCADE;
