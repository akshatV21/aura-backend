# Authentication, Sessions & RBAC Layer

Handled by `apps/auth` and enforced globally across all HTTP microservices via `@app/utils` (`Authorize` guard) and at the WebSocket handshake in `apps/rt-gateway`.

---

## 1. Role & Access Model

Everything in Aura is free for listeners; authorization separates catalog curation from normal listening:

| Role | Intended Users | Capabilities |
| --- | --- | --- |
| `admin` | Instance owner (`seed.ts` + promoted admins) | Everything: manage users/roles/sessions, manage genres, create/edit/publish/delete any artist, album, or track |
| `uploader` | Trusted friends promoted by `admin` | Create artists, draft albums, and tracks; upload audio/cover assets; edit/publish/delete catalog entities where `uploadedById === user.id` |
| `user` | Normal listener accounts (default on registration) | Stream audio, manage own profile/sessions/playlists/library, follow users/artists, control playback & Connect devices |

---

## 2. Username/Password & Token Lifecycle

Implemented in [auth.service.ts](file:///d:/coding/projects/aura/backend/apps/auth/src/auth.service.ts) and [tokens.ts](file:///d:/coding/projects/aura/backend/apps/auth/src/utils/tokens.ts):

```
POST /api/auth/register
  ├─ Normalize username (trim + lowercase, /^[a-z0-9_.-]+$/)
  ├─ Hash password with bcrypt (cost factor 12)
  └─ Always assign Role.user

POST /api/auth/login
  ├─ Verify bcrypt password hash
  ├─ Issue 15m JWT access token ({ id, role }, HS256 signed with AUTH_KEY)
  └─ Generate 48-byte random opaque refresh token
       └─ Store SHA-256(refreshToken) in Session table with random `family` UUID
```

### Rotating Refresh Tokens & Family Reuse Detection

```
POST /api/auth/refresh { refreshToken }
  │
  ├─ Look up Session by tokenHash = SHA-256(refreshToken)
  ├─ Not found? ─────────────────────────► 401 InvalidRefreshTokenError
  ├─ revokedAt !== null? ────────────────► Reuse detected! Atomically revoke
  │                                        ENTIRE `family` (updateMany where
  │                                        family = session.family) & return 401
  │                                        RefreshTokenReusedError
  ├─ expiresAt < now? ───────────────────► 401 RefreshTokenExpiredError
  └─ Valid: inside Prisma transaction, mark current session `revokedAt = now`,
            create new Session with SAME `family` & new SHA-256 tokenHash,
            and return fresh { accessToken, refreshToken }
```

This bounds stolen refresh tokens to a single use: if either the attacker or the legitimate client replays a previously rotated token, the entire session family is invalidated immediately.

---

## 3. Session & User Management

- **Session Controls (`/api/auth/sessions`)**: Users can list active sessions (with `userAgent`, `ip`, `createdAt`, `lastUsedAt`), log out one token (`POST /api/auth/logout`), revoke a single session (`DELETE /api/auth/sessions?sessionId=...`), or revoke all sessions (`DELETE /api/auth/sessions/all`).
- **Password Change (`PATCH /api/user/password`)**: Verifies `currentPassword`, hashes `newPassword` (`bcrypt` cost 12), and revokes existing sessions so stale tokens cannot persist after credential rotation.
- **Admin Endpoints (`@Auth({ roles: [Role.admin] })`)**:
  - `GET /api/admin/users`: Filter by `role` or search `q`.
  - `PATCH /api/admin/users/role?userId=...`: Promote/demote between `user`, `uploader`, and `admin` (guards against accidental self-demotion scenarios cleanly).
  - `DELETE /api/admin/users/sessions?userId=...`: Force-revoke all sessions for a user.
- **Social Graph (`PUT/DELETE /api/user/follow?userId=...`)**: Users can follow/unfollow other users, with transactional updates to `followerCount` and `followingCount` and cursor-paginated `followers?userId=...` / `following?userId=...` lists.

---

## 4. Shared Guard Mechanics (`@app/utils`)

- Defined in [authorize.guard.ts](file:///d:/coding/projects/aura/backend/libs/utils/src/auth/authorize.guard.ts).
- **Precedence**: Uses `Reflector.getAllAndOverride(AUTH_OPTIONS_KEY, [handler, class])` so method-level `@Auth(...)` overrides class-level `@Auth(...)` deterministically.
- **Open routes**: `@Auth({ isOpen: true })` skips JWT verification (`register`, `login`, `refresh`, `/api/health`).
- **Role checks**: When `options.roles` is non-empty, `Authorize` verifies `options.roles.includes(user.role)` after signature validation and throws `InsufficientPermissionsError` (`403 Forbidden`) otherwise.
- **Domain Errors**: Every module emits explicit `HttpException` subclasses serialized by [http-exception.filter.ts](file:///d:/coding/projects/aura/backend/libs/utils/src/filters/http-exception.filter.ts) into `{ success: false, error, message }`.
