# Player, HLS Streaming & Connect State Layer

Handled by `apps/player`, split into **adaptive HLS streaming** (`StreamService`), **Spotify Connect-style playback synchronization** (`PlayerStateService`), and **play-event ingestion** (`PlayEventsService`).

---

## 1. Adaptive HLS Streaming & Signed URL Caching

Implemented in [stream.service.ts](file:///d:/coding/projects/aura/backend/apps/player/src/stream/stream.service.ts) and [hls-rewriter.ts](file:///d:/coding/projects/aura/backend/apps/player/src/stream/hls-rewriter.ts):

### Access & Availability Gate
Before serving stream metadata or any playlist, `assertStreamableTrack(trackId, user)` confirms:
- `Track.status === 'ready'` and `hlsPath` is populated.
- Parent album is `published`, OR the caller is `admin`, OR the caller is an `uploader` who owns the track/album (allowing uploaders to preview draft tracks before publishing).

### Three-Step Playback Handshake
1. **`GET /api/player/stream?trackId=...`**: Returns `{ trackId, masterUrl, durationMs, loudness, peaksUrl }` where `masterUrl` points to `/api/player/stream/master.m3u8?trackId=...` and `peaksUrl` is a signed URL for `tracks/{trackId}/peaks.json` cached at `stream:peaks:{trackId}`.
2. **`GET /api/player/stream/master.m3u8?trackId=...`**: Fetches `master.m3u8` from `BUCKETS.AUDIO`, rewrites relative variant paths (`128k/index.m3u8` -> `index.m3u8?trackId=...&quality=128k`), caches at `stream:master:{trackId}`, and returns `Content-Type: application/vnd.apple.mpegurl`.
3. **`GET /api/player/stream/index.m3u8?trackId=...&quality=...`**:
   - Validates `quality` against `ALLOWED_QUALITIES` (`64k`, `96k`, `128k`, `192k`, `256k`, `320k`).
   - On cache miss at `stream:variant:{trackId}:{quality}`:
     1. Downloads raw `tracks/{trackId}/{quality}/index.m3u8`.
     2. Extracts **both** `#EXT-X-MAP:URI="init.mp4"` initialization header references and `.m4s` media segment filenames.
     3. Calls Supabase `createSignedUrls()` **once in a single batch** (`SIGNED_URL_TTL_SECONDS = 3600s`).
     4. Rewrites the playlist in-memory with signed HTTPS URLs and caches the result in Redis for `PLAYLIST_CACHE_TTL_SECONDS = 3000s`.

Setting the Redis playlist cache (`3000s`) **600 seconds shorter** than the storage signature expiry (`3600s`) prevents clients from receiving cached playlists whose segment URLs expire mid-playback, while keeping storage signing calls near-zero under load.

---

## 2. Multi-Device Playback State (Connect)

Backed by Redis (`PLAYER_STATE_TTL_SECONDS = 7d`) in [player-state.service.ts](file:///d:/coding/projects/aura/backend/apps/player/src/state/player-state.service.ts):

- **State**: `player:state:{userId}` stores `{ deviceId, trackId, contextType, contextId, positionMs, startedAt, isPlaying, shuffle, repeat, volume, updatedAt }`.
  - When `isPlaying` is true, read/pause/seek endpoints interpolate live elapsed progress using `positionMs + (Date.now() - startedAt)` without polling writes every second.
- **Queue & History**: `player:queue:{userId}` (Redis List, `LPUSH`/`RPOP`) and `player:history:{userId}` (capped at `MAX_HISTORY_LENGTH = 50`).
- **Transport Actions**:
  - `PUT /api/player/play` / `pause` / `seek` / `next` / `previous` (restarts current track if elapsed `> 3000ms`, otherwise pops from history) / `shuffle` / `repeat` (`off` | `context` | `track`) / `volume` (`0..100`).
  - `PUT /api/player/transfer { deviceId, play? }`: Verifies the target device exists in `devices:{userId}` (active within `DEVICE_STALE_MS = 120s`) before moving playback.
- **Real-Time Sync**: Every state mutation publishes `player:state` via `safeEmit()` on Redis `realtime:dispatch`, keeping all active devices for `user_${userId}` synchronized.

---

## 3. Telemetry Ingestion (`POST /api/player/events`)

Implemented in [play-events.controller.ts](file:///d:/coding/projects/aura/backend/apps/player/src/events/play-events.controller.ts) and [play-events.service.ts](file:///d:/coding/projects/aura/backend/apps/player/src/events/play-events.service.ts):
- Throttled at `60 req / 60s`.
- Resolves authoritative track metadata (`durationMs`, primary `artistId`) and pushes a `PlayEventJobData` job (`{ userId, trackId, artistId, durationMs, msPlayed, reason, contextType, contextId, playedAt }`) into `QUEUES.PLAYS`, returning `202 Accepted` without blocking the player client on Postgres writes.
