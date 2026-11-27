# Aura Load Tests (k6)

Lightweight [k6](https://k6.io/) load scripts targeting the Nginx API gateway (default `http://localhost:8080`).

## Prerequisites

- Install `k6` locally, or run via Docker (`grafana/k6`).
- Start the Aura stack (`docker compose up -d`), run migrations/seed, and have at least one published album with a `ready` track.

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `BASE_URL` | No | `http://localhost:8080` | Gateway or service base URL |
| `AUTH_TOKEN` | Yes (or credentials) | — | Bearer JWT access token |
| `USERNAME` | If no `AUTH_TOKEN` | — | Username used by `setup()` to obtain a JWT |
| `PASSWORD` | If no `AUTH_TOKEN` | — | Password used by `setup()` to obtain a JWT |
| `TRACK_ID` | For `stream` / `play-events` | `replace-with-ready-track-id` | CUID of a `ready` track on a `published` album |
| `QUALITY` | No | `128k` | HLS variant bitrate (`64k`, `128k`, `256k`, etc.) |
| `QUERIES` | No | `love,night,synth,chill,bass` | Comma-separated search terms for `search-and-browse.js` |
| `VUS` | No | Script default (`20` / `30`) | Virtual users |
| `DURATION` | No | `30s` | Test run duration |

## Running the Benchmarks

### 1. HLS Streaming (`stream.js`)
Verifies stream metadata (`GET /api/player/stream?trackId=...`), master playlist (`GET /api/player/stream/master.m3u8?trackId=...`), and Redis-cached signed variant playlists (`GET /api/player/stream/index.m3u8?trackId=...&quality=...`).
- **SLO Target**: `p(95) < 150ms`, error rate `< 1%`.

```bash
k6 run -e BASE_URL=http://localhost:8080 -e USERNAME=admin -e PASSWORD=ChangeMe123! -e TRACK_ID=<trackId> loadtests/stream.js
```

### 2. Play Event Ingestion (`play-events.js`)
Verifies `POST /api/player/events` BullMQ ingestion throughput (`202 Accepted`).  
Note: `POST /api/player/events` is throttled to 60 requests/minute per IP/user by default; adjust `VUS`/sleep or test against an environment tuned for load benchmarking.
- **SLO Target**: `p(95) < 100ms`, error rate `< 1%`.

```bash
k6 run -e BASE_URL=http://localhost:8080 -e AUTH_TOKEN=<jwt> -e TRACK_ID=<trackId> loadtests/play-events.js
```

### 3. Search, Browse & Trending (`search-and-browse.js`)
Exercises weighted PostgreSQL full-text + `pg_trgm` search (`GET /api/search`), `GET /api/browse/new-releases`, and Redis-cached trending charts (`GET /api/charts/trending`).
- **SLO Target**: `p(95) < 200ms`, error rate `< 1%`.

```bash
k6 run -e BASE_URL=http://localhost:8080 -e USERNAME=admin -e PASSWORD=ChangeMe123! loadtests/search-and-browse.js
```
