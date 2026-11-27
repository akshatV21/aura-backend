import { ContextType } from 'generated/prisma/enums'

export const DEFAULT_REDIS_TOKEN = 'default_IORedisModuleConnectionToken'

export const ALLOWED_QUALITIES = ['64k', '96k', '128k', '192k', '256k', '320k'] as const
export type StreamQuality = (typeof ALLOWED_QUALITIES)[number]

export const SIGNED_URL_TTL_SECONDS = 3600
export const PLAYLIST_CACHE_TTL_SECONDS = 3000
export const PLAYER_STATE_TTL_SECONDS = 7 * 24 * 60 * 60
export const DEVICE_STALE_MS = 2 * 60 * 1000
export const PREVIOUS_RESTART_THRESHOLD_MS = 3000
export const MAX_HISTORY_LENGTH = 50

export const REPEAT_MODES = ['off', 'context', 'track'] as const
export type RepeatMode = (typeof REPEAT_MODES)[number]

export const PLAY_EVENT_REASONS = ['end', 'skip', 'pause', 'seek', 'error'] as const
export type PlayEventReason = (typeof PLAY_EVENT_REASONS)[number]

export interface PlayEventJobData {
  userId: string
  trackId: string
  artistId: string
  durationMs: number
  msPlayed: number
  reason: PlayEventReason
  contextType: ContextType | null
  contextId: string | null
  playedAt: string
}

export interface PlayerState {
  deviceId: string | null
  trackId: string | null
  contextType: ContextType | null
  contextId: string | null
  positionMs: number
  startedAt: number
  isPlaying: boolean
  shuffle: boolean
  repeat: RepeatMode
  volume: number
  updatedAt: number
}
