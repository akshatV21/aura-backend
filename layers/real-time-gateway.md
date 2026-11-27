# Real-Time Gateway & Social Presence Layer

Handled by `apps/rt-gateway`, providing horizontally scalable WebSockets over `/ws/gateway` using **Socket.IO**, **`@socket.io/redis-adapter`**, and a shared Redis Pub/Sub bus.

---

## 1. Horizontal Scaling & CORS Hardening

Configured in [main.ts](file:///d:/coding/projects/aura/backend/apps/rt-gateway/src/main.ts) and [redis-io.adapter.ts](file:///d:/coding/projects/aura/backend/apps/rt-gateway/src/redis-io.adapter.ts):

- `RedisIoAdapter` opens dedicated Redis pub/sub clients (`connectToRedis(REDIS_URL)`) so room broadcasts (`server.to('user_<id>').emit(...)`) propagate transparently across multiple `rt-gateway` replicas.
- `parseCorsOrigins(CORS_ORIGINS, NODE_ENV)` enforces environment-aware origin policies on Socket.IO handshakes:
  - When `CORS_ORIGINS` is provided, only listed comma-separated origins are permitted (`credentials: true`).
  - When unset in `production`, cross-origin browser handshakes default to `false` (disabled); in development/test they default to `true`.

---

## 2. Authentication & Multi-Socket Presence ([gateway.service.ts](file:///d:/coding/projects/aura/backend/apps/rt-gateway/src/gateway.service.ts), [presence.service.ts](file:///d:/coding/projects/aura/backend/apps/rt-gateway/src/presence.service.ts))

```
Client connects to ws://.../ws/gateway
  │  handshake.auth.token (or Authorization: Bearer <jwt>)
  │  optional auth.deviceId, auth.deviceName, auth.deviceType
  ▼
Authorize.validateToken(token, AUTH_KEY)
  ├─ Invalid/expired ──► disconnect immediately
  └─ Valid { id, role }
       ├─ Join Socket.IO room: `user_${user.id}`
       ├─ PresenceService.registerConnection(...)
       │     ├─ SADD presence:sockets:${userId} ${socketId}  (TTL 300s)
       │     ├─ SADD presence:online ${userId}
       │     └─ HSET devices:${userId} ${deviceId} <DeviceInfo JSON> (TTL 300s)
       └─ Broadcast `devices:update` to `user_${user.id}`
```

### Multi-Tab & Heartbeat Behavior
- **Heartbeat**: Clients emit `heartbeat`; `PresenceService.heartbeat()` refreshes `lastSeenAt` and extends TTLs (`PRESENCE_TTL_SECONDS = 300s`) without tearing down sockets, replying `{ event: 'heartbeat:ack', data: { ts } }`.
- **Stale Device Filtering**: `getActiveDevices(userId)` filters out devices whose `lastSeenAt` exceeds `DEVICE_STALE_MS` (`120s`), which `apps/player` reads when rendering `GET /api/player/devices` or validating `PUT /api/player/transfer`.
- **Disconnect**: Removes `socketId` from `presence:sockets:${userId}` and removes the user from `presence:online` **only when `SCARD == 0`**, so closing one browser tab does not mark a multi-device user offline.

---

## 3. Redis Pub/Sub Dispatch Bus ([redis-subscriber.service.ts](file:///d:/coding/projects/aura/backend/apps/rt-gateway/src/redis-subscriber.service.ts))

Any backend service (`media`, `player`, `activity`) emits real-time events via `@app/utils` `safeEmit()` by publishing `{ userId, event, data }` to Redis channel `realtime:dispatch`. `RedisSubscriberService` receives each message and emits it to `user_${payload.userId}`:

| Event | Producer Service | Trigger |
| --- | --- | --- |
| `player:state` | `player` | Play, pause, seek, next, previous, shuffle, repeat, volume, queue, transfer |
| `devices:update` | `rt-gateway` | Device connects or disconnects |
| `track:ready` | `media` (`AudioProcessor`) | Track HLS + peaks transcode completes |
| `track:failed` | `media` (`AudioProcessor`) | Track audio validation or transcode fails |
| `friend:activity` | `activity` (`PlaysProcessor`) | Followed user logs a qualified play |

### Online-Only `friend:activity` Fan-Out
When a user logs a qualified play, `PlaysProcessor.fanOutFriendActivity()` looks up their followers and checks Redis `SMISMEMBER presence:online ...followerIds` in a single round-trip—publishing `friend:activity` payloads **only** for followers currently online, avoiding wasted Pub/Sub traffic for offline accounts.
