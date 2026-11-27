-- Enable pg_trgm for typo-tolerant trigram similarity matching
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Artist full-text + trigram search
ALTER TABLE "Artist"
  ADD COLUMN IF NOT EXISTS "searchVector" tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', coalesce("name", '')), 'A') ||
    setweight(to_tsvector('simple', coalesce("bio", '')), 'C')
  ) STORED;

CREATE INDEX IF NOT EXISTS "Artist_searchVector_gin_idx" ON "Artist" USING GIN ("searchVector");
CREATE INDEX IF NOT EXISTS "Artist_name_trgm_idx" ON "Artist" USING GIN ("name" gin_trgm_ops);

-- Album full-text + trigram search
ALTER TABLE "Album"
  ADD COLUMN IF NOT EXISTS "searchVector" tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', coalesce("title", '')), 'A') ||
    setweight(to_tsvector('simple', coalesce("label", '')), 'C')
  ) STORED;

CREATE INDEX IF NOT EXISTS "Album_searchVector_gin_idx" ON "Album" USING GIN ("searchVector");
CREATE INDEX IF NOT EXISTS "Album_title_trgm_idx" ON "Album" USING GIN ("title" gin_trgm_ops);

-- Track full-text + trigram search
ALTER TABLE "Track"
  ADD COLUMN IF NOT EXISTS "searchVector" tsvector GENERATED ALWAYS AS (
    to_tsvector('simple', coalesce("title", ''))
  ) STORED;

CREATE INDEX IF NOT EXISTS "Track_searchVector_gin_idx" ON "Track" USING GIN ("searchVector");
CREATE INDEX IF NOT EXISTS "Track_title_trgm_idx" ON "Track" USING GIN ("title" gin_trgm_ops);

-- Playlist full-text + trigram search
ALTER TABLE "Playlist"
  ADD COLUMN IF NOT EXISTS "searchVector" tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', coalesce("name", '')), 'A') ||
    setweight(to_tsvector('simple', coalesce("description", '')), 'C')
  ) STORED;

CREATE INDEX IF NOT EXISTS "Playlist_searchVector_gin_idx" ON "Playlist" USING GIN ("searchVector");
CREATE INDEX IF NOT EXISTS "Playlist_name_trgm_idx" ON "Playlist" USING GIN ("name" gin_trgm_ops);
