# Asynchronous Media & Transcoding Pipeline Layer

Handled by `apps/media`, decoupling large file transfers from NestJS via **signed direct-to-Supabase uploads** and **BullMQ background workers** running **FFmpeg** and **Sharp**.

---

## 1. Upload & Dispatch Flow

```
Client                          apps/media                      Supabase Storage         BullMQ + Workers
  │                                 │                                  │                        │
  │── POST /api/media/upload-url ──►│ Validate role/ownership & ext    │                        │
  │◄─ { uploadUrl, path } ──────────│─────────────────────────────────►│ Signed PUT in `uploads`│
  │                                 │                                  │                        │
  │── PUT binary directly ──────────┼─────────────────────────────────►│ temp/... stored        │
  │                                 │                                  │                        │
  │── POST .../uploaded { path } ──►│ Enforce path-prefix anti-tamper  │                        │
  │                                 │ Atomically set status=processing │                        │
  │◄─ 202 Accepted ─────────────────│ Enqueue QUEUES.AUDIO / IMAGE ───►│───────────────────────►│
```

### Security Invariants
- **Extension allowlists**: Audio (`mp3`, `wav`, `flac`, `m4a`, `aac`, `ogg`, `opus`) and images (`jpg`, `jpeg`, `png`, `webp`, `avif`).
- **Path-prefix verification**: Completion endpoints (`POST /api/media/tracks/uploaded?trackId=...`, `POST /api/media/images/uploaded`, `POST /api/media/avatar/uploaded`, `POST /api/media/playlists/cover/uploaded?playlistId=...`) verify that the supplied `path` matches the exact prefix minted for that target (`temp/audio/{trackId}/...`, `temp/images/{kind}/{targetId}/...`, `temp/avatars/{userId}/...`, `temp/playlists/{id}/...`) so a user cannot submit someone else's uploaded object path or traverse directories.
- **Magic-byte inspection ([magic.ts](file:///d:/coding/projects/aura/backend/apps/media/src/utils/magic.ts))**: Downloaded buffers are checked against binary signatures (ID3/MP3 sync frames, RIFF/WAVE, fLaC, MP4/M4A `ftyp`, OggS, ADTS AAC) before invoking FFmpeg, preventing disguised non-audio uploads.

---

## 2. Audio Transcoding Worker ([audio.processor.ts](file:///d:/coding/projects/aura/backend/apps/media/src/processors/audio.processor.ts))

Concurrency: `2` workers per `media` container. Processes tracks through explicit lifecycle stages:
`INIT -> DOWNLOAD -> VALIDATE -> PROBE -> LOUDNESS -> TRANSCODE -> PEAKS -> UPLOAD -> DATABASE -> COMPLETED`

1. **FFprobe (`ffmpeg/probe.ts`)**: Validates duration (`> 0` and `<= 20 min` `MAX_AUDIO_DURATION_MS`) and confirms an audio stream is present via typed `execFile` / `spawn` (never shell-interpolated).
2. **EBU R128 Loudness (`ffmpeg/loudness.ts`)**: Runs FFmpeg `loudnorm=I=-14:TP=-1:LRA=11:print_format=json` to measure integrated loudness (`LUFS`) for client normalization.
3. **Configurable fMP4 HLS (`ffmpeg/hls.ts`)**:
   - Reads `HLS_BITRATES` env (`64k,128k,256k` default, or `128k` single-rendition on Supabase Free tier to cut storage by ~70%).
   - Generates `master.m3u8` + per-bitrate `{quality}/index.m3u8`, `init.mp4`, and 6-second AAC `.m4s` segments inside an isolated temp directory (`mkdtemp`).
4. **Waveform Peaks (`ffmpeg/peaks.ts`)**: Extracts mono 8kHz PCM samples and folds amplitude envelopes into a normalized 200-point `peaks.json` array (`[0..1]`).
5. **Rollback Ledger & Temp Cleanup**:
   - Every uploaded key under `audio/tracks/{trackId}/...` is tracked in `uploadedPaths`. If an upload or DB write fails mid-flight, the `catch` block best-effort deletes all partial objects from `BUCKETS.AUDIO`.
   - Source files in `BUCKETS.UPLOADS` are deleted on success or **final attempt exhaustion** (`attemptsMade >= maxAttempts`), preserving `temp/` across transient BullMQ retries!
   - Always deletes the local OS `workDir` in `finally`.
6. **Completion Events**: Publishes `track:ready` or `track:failed` to `realtime:dispatch` via `safeEmit()` so the uploader's dashboard updates live over `/ws/gateway`.

---

## 3. Image Processing Worker ([image.processor.ts](file:///d:/coding/projects/aura/backend/apps/media/src/processors/image.processor.ts))

Concurrency: `4` workers. Handles `album_cover`, `artist_avatar`, `artist_banner`, `user_avatar`, and `playlist_cover`:
- Uses **Sharp** (`.rotate()` EXIF auto-orient, dimension guard `<= 8000x8000`) to generate cover-cropped WebP variants (`quality: 82`, `position: 'entropy'`):
  - Square entities: `sm` (`64x64`), `md` (`300x300`), `lg` (`640x640`)
  - `artist_banner`: `md` (`1280x400`), `lg` (`2560x800`)
- Computes a `4x4` **Blurhash** placeholder string (`blurhash` package) and extracts the **dominant `#rrggbb` hex color** from image channel statistics.
- Content-hashes raw bytes (`SHA-256` prefix) for immutable keys (`processed/{kind}/{hash}-{size}.webp`), updates the target Postgres record (`cover`/`avatar`/`banner`, `blurhash`, `color`), and cleans up stale previous image variants on `BUCKETS.IMAGES`.
