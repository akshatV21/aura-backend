# Aura: Music Streaming Backend Plan (Reconfigured)

## 1. Scope & Product Decisions

Aura is a production-engineered, Spotify-style music streaming backend built for personal use and friends, following the coding conventions of Lumina while fixing its structural edge cases.

- **Access model**: Everything is free (no billing, subscription tiers, quality caps, or skip limits).
- **Roles (`Role` enum)**:
  - `admin`: Full system access, including promoting/demoting users between `user`, `uploader`, and `admin`, plus managing the entire catalog.
  - `uploader`: Assigned by `admin`; permitted to create/edit/delete artists, albums, and tracks and upload audio/cover assets.
  - `user`: Standard listener account (playlists, likes, saves, artist/user follows, playback, Connect sync, listening history, friend activity).
- **Catalog curation**: Admin/uploader-curated (no self-serve artist Studio, no artist verification claims, no scheduled releases).
- **Authentication**: `username` + `password` registration and login, short-lived JWT access tokens (`15m`, payload `{ id, role }`), and rotating opaque refresh tokens stored hashed in `Session` with token-family reuse detection.
- **Streaming**: Adaptive bitrate HLS (fMP4 / AAC) with signed segment URLs. Target bitrates are configurable via `HLS_BITRATES` (e.g., `128k` to conserve Supabase Free tier storage, or `64k,128k,256k` for multi-rendition ABR).

---

## 2. Supabase Assessment (Postgres + Storage)

Using Supabase for **both PostgreSQL and file storage** is a solid starting point for a personal + friends setup:

- **PostgreSQL**: Connect runtime services through the **Supavisor transaction pooler** (port `6543`, `DATABASE_URL`), and run migrations through the **direct connection** (port `5432`, `DIRECT_URL` in `prisma.config.ts`).
- **Storage buckets**:
  - `uploads` (private): short-lived signed upload targets (`temp/`), deleted after transcoding.
  - `audio` (private): transcoded HLS playlists (`master.m3u8`, `v0/prog.m3u8`, segments) and waveform peaks JSON, served via cached signed URLs.
  - `images` (public): resized WebP artist avatars/banners, album covers, playlist covers, and user avatars.
- **Free-tier limits to watch out for**:
  - **Storage**: 1 GB (~1,000 minutes at a single `128k` bitrate, or ~450 minutes with `64k,128k,256k` combined).
  - **Egress**: 5 GB/month (~85 hours of `128k` listening per month across you and friends).
  - **Max single file upload**: 50 MB on Free tier (a typical 4-minute 16-bit/44.1kHz WAV is ~42 MB; FLAC/MP3/AAC are much smaller; Pro raises this to 5 GB, plus 100 GB storage and 250 GB egress).
- **Built-in mitigations**:
  1. `HLS_BITRATES` env allows running single-bitrate `128k` on Free tier and switching to `64k,128k,256k` later without code changes.
  2. `libs/storage` defines a `StorageProvider` interface (`STORAGE_PROVIDER` token), keeping Supabase isolated to `SupabaseStorageService` so migrating to Cloudflare R2 (zero egress fees) later is a single-adapter change.

---

## 3. Architecture (7 Microservices + 3 Shared Libraries)

```
Clients (Web / Mobile)
  │
  ▼
Nginx (path routing, CORS allowlist, rate limits, X-Request-Id, WS upgrade)
  ├── /api/auth, /api/user, /api/admin ──────────► auth
  ├── /api/artists, /albums, /tracks, /genres,
  │   /browse, /search, /catalog ────────────────► catalog
  ├── /api/library, /api/playlists ──────────────► library
  ├── /api/media ────────────────────────────────► media (FFmpeg + Sharp workers)
  ├── /api/player ───────────────────────────────► player
  ├── /api/me, /charts, /recommendations ────────► activity (play counting + stats workers)
  └── /ws/gateway ───────────────────────────────► rt-gateway (Socket.IO + Redis Pub/Sub)
```

Shared libraries in `libs/`:
- `libs/database`: `DatabaseService` (`PrismaPg` adapter), `DatabaseModule`, Prisma error code helpers (`P2002`, `P2025`, `P2003`).
- `libs/storage`: `StorageProvider` interface, `StorageService` (Supabase), `BUCKETS`, `StorageError`.
- `libs/utils`: `Authorize` guard (`isOpen` + `roles` via `getAllAndOverride`), `@Auth()`, `@AuthUser()`, `CustomValidationPipe`, `HttpExceptionFilter`, `bootstrapService()`, `validateEnv()`, `AppLoggerModule` (`nestjs-pino`), `AppThrottlerModule` (Redis-backed), `HealthModule`, `CursorPaginationDto`, `safeEmit()`.

---

## 4. API Surface (All under `/api`)

| Service | Endpoints |
|---|---|
| `auth` | `POST auth/register`, `auth/login`, `auth/refresh`, `auth/logout` · `GET/DELETE auth/sessions`, `DELETE auth/sessions/all` · `GET user/me`, `PATCH user/profile`, `GET user?username=...`, `PUT/DELETE user/follow?userId=...`, `GET user/followers\|following?userId=...` · `PATCH admin/users/role?userId=...`, `DELETE admin/users/sessions?userId=...` (`admin` only) |
| `catalog` | Public/Listener: `GET artists/detail?slug=...`, `artists/top-tracks?artistId=...`, `artists/albums?artistId=...`, `GET albums?albumId=...`, `GET tracks?trackId=...`, `genres`, `browse/new-releases`, `browse/genres?slug=...`, `search?q&type&limit&offset` · Uploader/Admin (`@Auth({ roles: ['admin', 'uploader'] })`): `POST/PATCH/DELETE artists`, `POST/PATCH/DELETE albums`, `POST albums/publish\|unpublish?albumId=...`, `POST albums/tracks?albumId=...`, `PATCH/DELETE tracks?trackId=...` |
| `media` | Uploader/Admin: `POST media/upload-url`, `POST media/tracks/uploaded?trackId=...`, `POST media/images/uploaded` · User: `POST media/avatar/upload-url`, `POST media/avatar/uploaded`, `POST media/playlists/cover/upload-url?playlistId=...`, `POST media/playlists/cover/uploaded?playlistId=...` |
| `player` | `GET player/stream?trackId=...`, `GET player/stream/master.m3u8?trackId=...`, `GET player/stream/index.m3u8?trackId=...&quality=...`, `GET player/state`, `PUT player/{play,pause,seek,next,previous,shuffle,repeat,volume,transfer}`, `POST/DELETE player/queue`, `GET player/devices`, `POST player/events` |
| `library` | `GET library` · `POST playlists`, `GET/PATCH/DELETE playlists?playlistId=...`, `POST playlists/tracks?playlistId=...`, `DELETE playlists/tracks?playlistId=...&entryId=...`, `PATCH playlists/tracks/position?playlistId=...&entryId=...`, `PUT/DELETE playlists/collaborators?playlistId=...&userId=...`, `PUT/DELETE playlists/follow?playlistId=...` · `GET/PUT/DELETE library/tracks`, `GET/PUT/DELETE library/albums`, `GET/PUT/DELETE library/artists` |
| `activity` | `GET me/recently-played`, `me/top/tracks`, `me/top/artists`, `charts/trending`, `recommendations/daily-mix`, `recommendations/radio?trackId=...` |
| `rt-gateway` | `ws /ws/gateway` events: `player:state`, `devices:update`, `track:ready`, `track:failed`, `friend:activity` |

---

## 5. Delivery Roadmap

| Phase | Scope | Exit Criteria |
|---|---|---|
| **0 (Done)** | Monorepo scaffold, Prettier/ESLint, Prisma schema + seed, `libs/database`, `libs/storage`, `libs/utils`, 7 service shells, unified `Dockerfile`, Nginx, CI | `prisma generate`, `typecheck`, `lint`, `test`, and `build:all` pass |
| **1 (Done)** | **Auth, Users & Roles**: register/login (`username` + `password`), refresh rotation + family reuse revocation, sessions, profiles, user follows, `admin` role assignment (`admin`/`uploader`/`user`) | Unit tests pass including refresh reuse revocation and role guards; `auth` service compiles |
| **2 (Done)** | **Catalog CRUD**: artist/album/track/genre management (`admin`/`uploader`), album publishing, browse & genre endpoints | Unit tests pass for artists, albums, tracks, genres, and browse; `catalog` compiles cleanly |
| **3 (Done)** | **Media Pipeline**: signed uploads, Sharp WebP + blurhash + dominant colour, FFmpeg probe + EBU R128 loudness + configurable HLS transcode + waveform peaks, rollback ledger, `track:ready` WS event | Unit tests pass for FFmpeg utilities, MediaService, AudioProcessor, and ImageProcessor; `media` compiles cleanly |
| **4 (Done)** | **Player & Streaming**: HLS master/variant serving with Redis-cached signed segment URLs, playback state + queue in Redis, Connect-style multi-device sync, play event ingestion | Unit tests pass for HLS rewriter, stream service, player state, and play events; `player` compiles cleanly |
| **5 (Done)** | **Library & Playlists**: playlists with fractional ordering, collaborative editing, liked tracks, saved albums, artist follows, sidebar library query | Unit tests pass for fractional indexing, playlists, and collections; `library` compiles cleanly |
| **6 (Done)** | **Activity & Stats**: play-event consumer (`>= 30s` + Redis dedupe), 30s batched Postgres playCount flush, HyperLogLog monthly listeners, trending charts, listening history | Unit tests pass for play qualification, batched flush + rollback, monthly listeners, history, and trending; `activity` compiles cleanly |
| **7 (Done)** | **Full-Text Search**: raw SQL migration adding `tsvector` generated columns + GIN + `pg_trgm` indexes, weighted search ranking | Prefix + typo-tolerant ranked search across tracks, albums, artists, and playlists verified via unit tests; `catalog` compiles cleanly |
| **8 (Done)** | **Real-Time & Recommendations**: Socket.IO Redis adapter for horizontal scaling, presence & device registry, online-only friend activity fan-out, nightly co-occurrence Daily Mix & track radio | Unit tests pass for presence, co-occurrence, Daily Mix, track radio, and online-only friend fan-out; `rt-gateway` and `activity` compile cleanly |
| **9 (Done)** | **Hardening, Load Tests & Docs**: rt-gateway ESLint/CORS hardening, DEP0190 & Jest stability fixes, k6 load scripts (`stream`, `play-events`, `search-and-browse`), OpenAPI spec (`api-spec.yaml`), `README.md`, and `layers/*.md` architecture docs | k6 benchmarks, OpenAPI spec, and layer documentation complete; lint (0 warnings), typecheck, tests, and full build pass |
