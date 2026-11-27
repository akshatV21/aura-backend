# Aura — Music Streaming Backend

Production-engineered Spotify-style music streaming backend built as a **NestJS monorepo (7 microservices + 3 shared libraries)** with **PostgreSQL (Prisma 7 + `@prisma/adapter-pg`)**, **Supabase Storage**, **Redis + BullMQ**, **FFmpeg**, **Sharp**, **Socket.IO**, and **Nginx**.

Everything in Aura is free for listeners (`user`), while catalog uploads are curated by the instance owner (`admin`) and trusted promoted friends (`uploader`).

---

## Architecture Overview

```
Clients ──► Nginx (:8080)
              ├── /api/auth, /api/user, /api/admin          ──► auth       (3001)
              ├── /api/artists, albums, tracks, genres,
              │   /api/browse, /api/search                  ──► catalog    (3002)
              ├── /api/library, /api/playlists              ──► library    (3003)
              ├── /api/media                                ──► media      (3004, FFmpeg + Sharp)
              ├── /api/player                               ──► player     (3005)
              ├── /api/me, /api/charts, /api/recommendations──► activity   (3006)
              └── /ws/gateway                               ──► rt-gateway (3007, Socket.IO)
```

### Architecture Deep Dives (`layers/`)

- [System Design & Infrastructure](file:///d:/coding/projects/aura/backend/layers/system-design.md) — Monorepo topology, Nginx gateway, Supabase pooler vs direct connections, `StorageProvider` abstraction, Redis roles, Docker & CI.
- [Authentication & RBAC](file:///d:/coding/projects/aura/backend/layers/auth-and-rbac.md) — Username/password auth, 15m JWTs, rotating refresh tokens with family reuse detection, `admin`/`uploader`/`user` roles.
- [Catalog & Full-Text Search](file:///d:/coding/projects/aura/backend/layers/catalog-and-search.md) — Artist/album/track lifecycle, publish invariants, `BigInt` serialization, PostgreSQL `'simple'` `tsvector` + GIN + `pg_trgm` weighted search.
- [Media & Transcoding Pipeline](file:///d:/coding/projects/aura/backend/layers/media-pipeline.md) — Signed direct uploads, magic-byte sniffer, typed FFmpeg fMP4 HLS (`HLS_BITRATES`) + EBU R128 + 200-pt peaks, Sharp WebP + Blurhash + dominant color.
- [Player & HLS Streaming](file:///d:/coding/projects/aura/backend/layers/player-and-streaming.md) — Signed HLS manifest rewriting + Redis caching (`3000s < 3600s`), Connect multi-device state/queue, play telemetry ingestion.
- [Library & Playlists](file:///d:/coding/projects/aura/backend/layers/library-and-playlists.md) — Collation-safe base-36 fractional indexing for O(1) track reordering, collaborators, idempotent saves/follows, sidebar feed.
- [Activity & Recommendations](file:///d:/coding/projects/aura/backend/layers/activity-and-recommendations.md) — Qualified play dedupe, 30s atomic batched Postgres `playCount` flush, 28d HyperLogLog monthly listeners, trending charts, nightly co-occurrence Daily Mix & Track Radio.
- [Real-Time Gateway & Presence](file:///d:/coding/projects/aura/backend/layers/real-time-gateway.md) — Socket.IO Redis adapter, CORS hardening, multi-tab presence, device heartbeats, online-only `friend:activity` fan-out.

Additional references:
- Unified OpenAPI 3.0.3 Spec: [api-spec.yaml](file:///d:/coding/projects/aura/backend/api-spec.yaml) (all IDs/slugs are passed as validated query parameters; individual service Swagger UIs are also served at `/api/docs` when `NODE_ENV !== 'production'`).
- Implementation Roadmap: [docs/PLAN.md](file:///d:/coding/projects/aura/backend/docs/PLAN.md)
- Load Testing Guide: [loadtests/README.md](file:///d:/coding/projects/aura/backend/loadtests/README.md)

---

## Quickstart

### 1. Environment Configuration

```bash
cp .env.example .env
```

Update `.env` with:
- `DATABASE_URL`: Supabase Supavisor transaction pooler URI (port `6543`, `?pgbouncer=true`)
- `DIRECT_URL`: Supabase direct Postgres URI (port `5432`, used by Prisma migrations)
- `SUPABASE_URL` & `SUPABASE_KEY` (`service_role` key for signed upload/download URLs)
- `AUTH_KEY` (at least 32 random chars)
- `HLS_BITRATES` (`128k` to conserve Supabase Free tier storage, or `64k,128k,256k` for adaptive multi-bitrate HLS)

In your Supabase project, ensure the three buckets exist:
- `uploads` (**private**)
- `audio` (**private**)
- `images` (**public**)

### 2. Install Dependencies, Generate Client & Migrate

```bash
npm ci
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
```

### 3. Run via Docker Compose (Recommended)

Starts Redis, all 7 microservices (with FFmpeg installed only in `media`), and the Nginx gateway at `http://localhost:8080`:

```bash
docker compose up --build -d
```

### 4. Local Development

Start Redis (`docker compose up -d redis`), then launch individual services with hot reload:

```bash
npm run start:auth:dev
npm run start:catalog:dev
npm run start:library:dev
npm run start:media:dev
npm run start:player:dev
npm run start:activity:dev
npm run start:rt-gateway:dev
```

---

## Verification, Testing & Benchmarking

```bash
npm run format      # Prettier check/write across apps, libs, seed
npm run typecheck   # Full monorepo TypeScript check
npm run lint        # ESLint across apps and libs
npm test            # Jest unit & service test suites
npm run build:all   # Compile all 7 NestJS services with webpack
```

Run k6 load benchmarks against a running stack (see [loadtests/README.md](file:///d:/coding/projects/aura/backend/loadtests/README.md)):

```bash
k6 run -e USERNAME=admin -e PASSWORD=ChangeMe123! -e TRACK_ID=<trackId> loadtests/stream.js
k6 run -e USERNAME=admin -e PASSWORD=ChangeMe123! -e TRACK_ID=<trackId> loadtests/play-events.js
k6 run -e USERNAME=admin -e PASSWORD=ChangeMe123! loadtests/search-and-browse.js
```
