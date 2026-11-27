# Activity, Analytics & Recommendations Layer

Handled by `apps/activity`, processing raw play telemetry asynchronously into **authoritative play counts**, **HyperLogLog monthly listeners**, **trending charts**, **listening history**, and **personalized recommendations**.

---

## 1. Play Qualification & Deduplication ([plays.processor.ts](file:///d:/coding/projects/aura/backend/apps/activity/src/processors/plays.processor.ts))

BullMQ consumes `QUEUES.PLAYS` (`concurrency: 5`):

1. **Qualification threshold (`computeQualificationThresholdMs`)**:
   - Standard tracks: `msPlayed >= 30,000ms` (30s).
   - Short tracks (`< 37.5s`): `msPlayed >= floor(durationMs * 0.8)` (80% completion).
2. **Redis Deduplication**:
   - `SET play:dedupe:{userId}:{trackId} 1 EX <ttl> NX` where `<ttl> = max(30, ceil(durationMs / 1000))`.
   - Rapid repeat events or duplicate submissions inside one playback window are recorded in `Play` with `counted: false`, preventing artificial count inflation.
3. **Hot-Path Redis Fan-Out (for `counted: true`)**:
   - `HINCRBY plays:buffer {trackId} 1` (decouples PostgreSQL row locks from play spikes).
   - `PFADD listeners:{artistId}:{yyyymmdd} {userId}` (`35d` TTL) + `SADD listeners:active-artists {artistId}` for approximate distinct monthly listeners using ~12 KB per artist/day instead of huge sets.
   - `ZINCRBY trending:{yyyymmdd} 1 {trackId}` (`35d` TTL) for real-time daily chart scoring.
   - Non-blocking `safeEmit(fanOutFriendActivity(...))` for online followers (see `real-time-gateway.md`).

---

## 2. Scheduled Maintenance & Co-Occurrence ([activity-maintenance.processor.ts](file:///d:/coding/projects/aura/backend/apps/activity/src/processors/activity-maintenance.processor.ts))

BullMQ repeatable jobs scheduled via `upsertJobScheduler`:

1. **`flush-plays` (every 30s)**:
   - Atomically swaps `RENAME plays:buffer plays:buffer:flushing:{flushId}` so concurrent `HINCRBY` writes go straight into a fresh hash without losing events.
   - Executes a **single batched SQL statement**:
     ```sql
     UPDATE "Track" AS t
     SET "playCount" = t."playCount" + v.delta
     FROM (VALUES (...)) AS v(id, delta)
     WHERE t.id = v.id
     ```
   - **Rollback safety**: If the SQL update fails, `HINCRBY` restores every delta back into `plays:buffer` before rethrowing for BullMQ retry.
2. **`rollup-monthly-listeners` (daily)**:
   - Pops active artist IDs (`listeners:active-artists`) and runs `PFCOUNT` across the last 28 daily HyperLogLog keys (`listeners:{artistId}:{yyyymmdd}`) to update `Artist.monthlyListeners`.
3. **`build-cooccurrence` (nightly, [cooccurrence.ts](file:///d:/coding/projects/aura/backend/apps/activity/src/recommendations/cooccurrence.ts))**:
   - Reads distinct `(userId, trackId)` qualified plays from the past 90 days (up to 50,000 pairs).
   - Computes symmetric **cosine similarity**:
     $$\text{sim}(A, B) = \frac{|U_A \cap U_B|}{\sqrt{|U_A| \cdot |U_B|}}$$
   - Retains top 20 neighbors per track and caches `recs:similar:{trackId}` in Redis (`48h` TTL).

---

## 3. Listener APIs (`apps/activity`)

- **Listening History (`/api/me/...`, [history.service.ts](file:///d:/coding/projects/aura/backend/apps/activity/src/history/history.service.ts))**:
  - `GET /api/me/recently-played`: Cursor-paginated `Play` history hydrated with full track/album/artist info.
  - `GET /api/me/top/tracks` & `GET /api/me/top/artists`: Aggregated over `short` (`28d`), `medium` (`180d`), or `long` (all-time) counted plays.
- **Trending Charts (`GET /api/charts/trending`, [charts.service.ts](file:///d:/coding/projects/aura/backend/apps/activity/src/charts/charts.service.ts))**:
  - Aggregates `trending:{yyyymmdd}` keys over `1..30` days using `ZUNIONSTORE` into a temporary 5-minute cached key (`300s` TTL), filtering to `ready` tracks on `published` albums.
  - Falls back automatically to a grouped PostgreSQL `Play` query when Redis chart keys are cold.
- **Recommendations ([recommendations.service.ts](file:///d:/coding/projects/aura/backend/apps/activity/src/recommendations/recommendations.service.ts))**:
  - `GET /api/recommendations/daily-mix`: Blends up to ~40% user seed tracks (recent + liked) with co-occurrence neighbor expansions and popular tracks, shuffled deterministically per `(userId, YYYYMMDD)` via `deterministicShuffle()` and cached for 24h at `recs:daily-mix:{userId}:{yyyymmdd}`.
  - `GET /api/recommendations/radio?trackId=...`: Expands `recs:similar:{trackId}` neighbors first, falling back smoothly to same-artist and same-genre tracks so Track Radio always returns playable tracks even for cold-start catalogs.
