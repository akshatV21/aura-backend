# System Design & Infrastructure Layer

Aura is a containerized NestJS monorepo backend built with **7 independent microservices**, **3 shared workspace libraries**, an **Nginx API/WebSocket gateway**, **Supabase** (PostgreSQL + Storage), and **Redis** (cache, BullMQ queues, Pub/Sub, Socket.IO adapter, presence).

---

## 1. Monorepo Architecture

```
Clients (Web / Mobile / Desktop)
  │
  ▼  HTTP & WebSocket (:8080)
Nginx API Gateway (docker/nginx/templates/default.conf.template)
  ├── /api/auth/, /api/user, /api/admin/       ──► auth (:3001 -> 3000)
  ├── /api/{artists,albums,tracks,genres,
  │        browse,search,catalog}              ──► catalog (:3002 -> 3000)
  ├── /api/{library,playlists}                 ──► library (:3003 -> 3000)
  ├── /api/media/                              ──► media (:3004 -> 3000)   [+ FFmpeg]
  ├── /api/player/                             ──► player (:3005 -> 3000)
  ├── /api/{me,charts,recommendations,activity}──► activity (:3006 -> 3000)
  └── /ws/gateway                              ──► rt-gateway (:3007 -> 3000)
```

### Microservices (`apps/`)

| Service | Responsibilities | Workers / Stateful Roles |
| --- | --- | --- |
| `auth` | Username/password auth, rotating refresh tokens, sessions, user profiles, follows, admin RBAC | Stateless HTTP |
| `catalog` | Genres, artists, albums, tracks CRUD, publishing, browse feeds, full-text + trigram search | Stateless HTTP |
| `library` | Playlists (fractional ordering, collaborators, follows), liked tracks, saved albums, artist follows | Stateless HTTP |
| `media` | Signed upload URLs, upload verification, magic-byte validation | BullMQ workers (`audio`, `image`) with FFmpeg + Sharp |
| `player` | HLS manifest serving & signed segment caching, Connect state/queue/devices, play-event ingestion | Redis Connect state + BullMQ producer (`plays`) |
| `activity` | Listening history, user top items, trending charts, Daily Mix, Track Radio | BullMQ workers (`plays`, `activity` cron schedulers) |
| `rt-gateway` | WebSocket connections, device heartbeat & online presence, Redis Pub/Sub dispatch | Socket.IO + `@socket.io/redis-adapter` |

### Shared Workspace Libraries (`libs/`)

- **`@app/database` ([libs/database](file:///d:/coding/projects/aura/backend/libs/database/src/index.ts))**: `DatabaseService` extending `PrismaClient` with `@prisma/adapter-pg` (`DATABASE_URL` pooled connection) plus Prisma error predicates (`P2002`, `P2025`, `P2003`).
- **`@app/storage` ([libs/storage](file:///d:/coding/projects/aura/backend/libs/storage/src/index.ts))**: `StorageProvider` contract (`STORAGE_PROVIDER` injection token) backed by `SupabaseStorageService` across three buckets (`uploads`, `audio`, `images`). Swapping to Cloudflare R2 or S3 later requires implementing one provider class.
- **`@app/utils` ([libs/utils](file:///d:/coding/projects/aura/backend/libs/utils/src/index.ts))**: `bootstrapService()` (Helmet, global `/api` prefix, `CustomValidationPipe`, `HttpExceptionFilter`, Pino logging, Swagger in non-production), `validateEnv()`, `Authorize` guard + `@Auth()` / `@AuthUser()`, `AppThrottlerModule` (Redis-backed rate limits), `HealthModule`, `CursorPaginationDto`, and `safeEmit()`.

---

## 2. Database & Storage Topology (Supabase)

- **PostgreSQL Connection Split**:
  - Runtime services connect via `DATABASE_URL` to Supabase's **Supavisor transaction pooler** (port `6543`, `?pgbouncer=true`) using `@prisma/adapter-pg`.
  - Schema migrations (`prisma migrate deploy`) connect via `DIRECT_URL` (port `5432`) configured in [prisma.config.ts](file:///d:/coding/projects/aura/backend/prisma.config.ts).
- **Storage Buckets**:
  - `uploads` (private): short-lived signed upload targets under `temp/`; source files are deleted after processing succeeds or permanently fails.
  - `audio` (private): transcoded fMP4 AAC HLS variants (`tracks/{trackId}/master.m3u8`, `{quality}/index.m3u8`, `init.mp4`, `.m4s`) and `peaks.json`, served exclusively through signed URLs.
  - `images` (public): resized WebP variants (`64px`, `300px`, `640px` or banner `1280x400`, `2560x800`) stored under content-hashed keys (`processed/{kind}/{hash}-{size}.webp`).

---

## 3. Redis Roles

A single Redis instance (`redis:7-alpine` with AOF persistence in `docker-compose.yml`) backs:
1. **HTTP Rate Limiting**: `@nest-lab/throttler-storage-redis` behind `AppThrottlerModule`.
2. **HLS Signed Manifest Caching**: `stream:peaks:{trackId}`, `stream:master:{trackId}`, `stream:variant:{trackId}:{quality}` (`3000s` TTL < `3600s` signed URL expiry).
3. **Connect Playback State**: per-user player hash/JSON, queue list, and playback history (`7d` TTL).
4. **BullMQ Queues**: `audio`, `image`, `plays`, `activity` (interval play-count flush + daily rollups).
5. **High-Throughput Counters & Sets**: `plays:buffer`, `play:dedupe:{userId}:{trackId}`, `listeners:{artistId}:{yyyymmdd}` HyperLogLog, `trending:{yyyymmdd}` sorted sets.
6. **Real-Time Dispatch & Scaling**: `realtime:dispatch` Pub/Sub channel + Socket.IO Redis adapter pub/sub + `presence:online` / `devices:{userId}`.

---

## 4. Nginx Gateway & Containerization

- **Unified Multi-Stage Dockerfile ([docker/Dockerfile](file:///d:/coding/projects/aura/backend/docker/Dockerfile))**: Builds any of the 7 apps via `ARG APP=<name>` and optionally installs `ffmpeg` (`ARG INSTALL_FFMPEG=true` only for `media`). Containers run as non-root `node` with an HTTP `/api/health` check.
- **Nginx Reverse Proxy ([docker/nginx/templates/default.conf.template](file:///d:/coding/projects/aura/backend/docker/nginx/templates/default.conf.template))**:
  - Enforces `CORS_ORIGIN_REGEX`, disables `server_tokens`, caps request bodies at `25M`.
  - Applies stricter `api_auth` (`5r/s`, burst `10`) on `/api/auth/` and `api_default` (`30r/s`) elsewhere.
  - Upgrades `/ws/gateway` WebSocket connections with `3600s` read/send timeouts.
- **CI Pipeline ([.github/workflows/ci.yml](file:///d:/coding/projects/aura/backend/.github/workflows/ci.yml))**: Runs `prisma generate`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build:all`, and matrix Docker build verification for all 7 services.
