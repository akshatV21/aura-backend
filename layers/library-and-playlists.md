# Library & Playlists Layer

Handled by `apps/library`, providing **O(1) single-row playlist reordering**, collaborative playlist editing, idempotent saves/follows, and a unified library sidebar.

---

## 1. Collation-Safe Fractional Indexing ([fractional-index.ts](file:///d:/coding/projects/aura/backend/apps/library/src/utils/fractional-index.ts))

Reordering tracks in a traditional integer-indexed table requires rewriting $O(N)$ rows on every drag-and-drop. Aura stores a lexicographically sortable string `PlaylistTrack.position` (`@@unique([playlistId, position])`) using a custom base-36 midpoint allocator:

```
Position alphabet: "0123456789abcdefghijklmnopqrstuvwxyz" (36 chars)
Ordering:          ASCII-monotonic lowercase alphanumeric
Why lowercase?     Matches UTF-8 / C / en_US.UTF-8 PostgreSQL collations identically,
                   avoiding mixed-case ASCII vs Unicode locale sorting bugs!
```

### Invariants
- Every generated key is validated **never to end with `'0'`** (ensuring there is always room strictly between any two adjacent keys without collision).
- `generateKeyBetween(a, b)` computes a single midpoint string between left bound `a` (`null` = start) and right bound `b` (`null` = end).
- `generateNKeysBetween(a, b, count)` batch-allocates evenly spaced keys when appending up to 50 tracks in one `POST /api/playlists/tracks?playlistId=...` request.

### Reorder Request (`PATCH /api/playlists/tracks/position?playlistId=...&entryId=...`)
1. Accepts `{ beforeId?, afterId? }` referencing neighbor `PlaylistTrack.id` entries in the same playlist (allowing duplicate tracks in a playlist to move independently!).
2. Fetches the bounds `(before.position, after.position)`, verifies `before.position < after.position`, generates one midpoint key, and executes a **single-row `UPDATE`** inside a transaction plus `Playlist.updatedAt` touch.

---

## 2. Playlists, Visibility & Collaborators ([playlists.service.ts](file:///d:/coding/projects/aura/backend/apps/library/src/playlists/playlists.service.ts))

- **Duplicate tracks**: Allowed cleanly because `PlaylistTrack` has its own `id` (`cuid`) rather than a composite `(playlistId, trackId)` primary key.
- **Access Matrix**:
  - Read (`GET /api/playlists?playlistId=...`): Allowed if `visibility === 'public'`, or user is `owner`, or user is in `PlaylistCollaborator`.
  - Mutate tracks & metadata: Allowed for `owner`, or collaborator when `collaborative === true` (with metadata changes `visibility`/`collaborative` and collaborator management restricted to `owner`).
  - Delete playlist: `owner` only.
- **Counters & Totals**: Adding/removing tracks validates that each track is `ready` and updates `Playlist.trackCount` and `Playlist.durationMs` transactionally.
- **Playlist Follows (`PUT/DELETE /api/playlists/follow?playlistId=...`)**: Users can follow public playlists (`PlaylistFollow`) with transactional `followerCount` maintenance.

---

## 3. Collections & Unified Sidebar ([collections.service.ts](file:///d:/coding/projects/aura/backend/apps/library/src/collections/collections.service.ts))

- **Idempotent Actions (`PUT` / `DELETE`)**:
  - `library/tracks?trackId=...`: `LikedTrack` (only `ready` tracks).
  - `library/albums?albumId=...`: `SavedAlbum` (only `published` albums).
  - `library/artists?artistId=...`: `ArtistFollow` (transactionally increments/decrements `Artist.followerCount` only when a row is actually inserted/deleted, preventing drift on repeated `PUT`/`DELETE` calls).
- **Unified Sidebar (`GET /api/library`)**: Queries owned playlists, followed playlists, saved albums, followed artists, and liked-track count in parallel, merging owned/followed playlists, albums, and artists into a single recency-sorted feed (`updatedAt` / `createdAt` DESC) tailored for desktop/mobile sidebar rendering.
