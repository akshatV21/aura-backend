# Catalog Curation & Full-Text Search Layer

Managed by `apps/catalog`, separating **admin/uploader catalog curation** from **listener discovery & weighted Postgres search**.

---

## 1. Catalog Entities & Ownership Model

- **Genres (`/api/genres`)**: Admin-only creation/deletion (`name`, unique `slug`, delete via `DELETE /api/genres?genreId=...`); public read list.
- **Artists (`/api/artists`)**: Created by `admin` or `uploader` (`uploadedById` recorded on creation). Supports unique `slug` (`GET /api/artists/detail?slug=...`), bio, blurhash/color metadata, album listings (`GET /api/artists/albums?artistId=...`), and top tracks ordered by `playCount` (`GET /api/artists/top-tracks?artistId=...`).
- **Albums (`/api/albums`)**: Created in `draft` state with `AlbumType` (`album`, `single`, `ep`, `compilation`), optional `releaseDate`, `label`, and `AlbumGenre` links.
  - Draft visibility: `GET /api/albums/drafts` returns all drafts to `admin`, or only `uploadedById === user.id` drafts to `uploader`. Listeners querying unpublished albums receive `404`.
  - **Publish invariants (`POST /api/albums/publish?albumId=...`)**:
    1. Album must have at least **1 track**.
    2. Every track on the album must have `status === 'ready'` (no `pending`, `processing`, or `failed` tracks).
    3. Transactionally sets `status = 'published'`, stamps `publishedAt` if unset, and recomputes `trackCount` + `durationMs` from ready tracks.
- **Tracks (`POST /api/albums/tracks?albumId=...`, `GET/PATCH/DELETE /api/tracks?trackId=...`)**:
  - Ordered by `(discNumber, trackNumber)` (`@@unique([albumId, discNumber, trackNumber])`).
  - Supports multi-artist credits via `TrackArtist` (`primary` / `featured` + `order`).
  - **BigInt Serialization**: Prisma `Track.playCount` is `BigInt` (`@default(0)`). Response serializers convert `playCount` safely (e.g., `Number` / string-safe serialization) so NestJS JSON serialization never fails with `Do not know how to serialize a BigInt`.
  - **Delete cleanup**: Deleting a track recomputes parent album `trackCount` and `durationMs`, and performs best-effort cleanup of HLS artifacts (`tracks/{id}/...`) and source files in Supabase Storage.

### Uploader Ownership Rule

For `PATCH` / `DELETE` / `publish` / `unpublish` / `addTrack`:
- `admin` can mutate any artist, album, or track.
- `uploader` can mutate entities only where `uploadedById === user.id` (falling back to parent album ownership for tracks).

---

## 2. Weighted PostgreSQL Search (`apps/catalog/src/search`)

Implemented via the raw SQL migration [20261126000001_full_text_search/migration.sql](file:///d:/coding/projects/aura/backend/prisma/migrations/20261126000001_full_text_search/migration.sql) and [search.service.ts](file:///d:/coding/projects/aura/backend/apps/catalog/src/search/search.service.ts):

### Schema & Index Design

- Enables the `pg_trgm` extension.
- Adds `GENERATED ALWAYS AS (...) STORED` `tsvector` columns using PostgreSQL's `'simple'` text search configuration (better for song titles, artist names, and mixed-language music metadata than English stemming, which mangles proper nouns):
  - `Artist`: `setweight(to_tsvector('simple', coalesce("name", '')), 'A')`
  - `Album`: `setweight(to_tsvector('simple', coalesce("title", '')), 'A')`
  - `Track`: `setweight(to_tsvector('simple', coalesce("title", '')), 'A')`
  - `Playlist`: `setweight(to_tsvector('simple', coalesce("name", '')), 'A') || setweight(to_tsvector('simple', coalesce("description", '')), 'B')`
- Creates **GIN indexes** on each `searchVector` column plus **GIN trigram (`gin_trgm_ops`) indexes** on names/titles for fuzzy typo matching (`similarity(...) > 0.25`) and escaped `ILIKE` substring matching.

### Query Pipeline

1. **Sanitization (`search-query.ts`)**: `buildPrefixTsQuery(q)` strips tsquery metacharacters (`& | ! : * ( ) ' \`) and emits `'token1':* & 'token2':*` for prefix matching as the user types. `escapeLikePattern(q)` escapes `%`, `_`, and `\` before `ILIKE ... ESCAPE '\'`.
2. **Ranking Formula (Tracks)**:
   ```sql
   COALESCE(ts_rank_cd(t."searchVector", to_tsquery('simple', $tsQuery)), 0) * 2.0
   + similarity(t."title", $q) * 1.5
   + LN(1 + GREATEST(t."playCount"::double precision, 0)) * 0.25
   ```
   Artists, albums, and playlists combine `ts_rank_cd`, `similarity`, and log-scaled `followerCount` / recency while enforcing visibility filters (`Album.status = 'published'`, `Track.status = 'ready'`, `Playlist.visibility = 'public'`).
3. **Hydration**: Raw SQL returns ranked IDs only; Prisma hydrates full relational models in ranked order, attaching `isLiked` for the requesting user on tracks.
