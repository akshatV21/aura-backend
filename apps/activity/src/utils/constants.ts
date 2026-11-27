import { ContextType } from 'generated/prisma/enums'

export const DEFAULT_REDIS_TOKEN = 'default_IORedisModuleConnectionToken'

export const QUALIFIED_PLAY_MIN_MS = 30_000
export const PLAY_DEDUPE_MIN_SECONDS = 30
export const PLAYS_BUFFER_KEY = 'plays:buffer'
export const LISTENERS_ACTIVE_ARTISTS_KEY = 'listeners:active-artists'
export const PRESENCE_ONLINE_KEY = 'presence:online'
export const DAILY_METRIC_TTL_SECONDS = 35 * 24 * 60 * 60
export const TRENDING_CACHE_TTL_SECONDS = 300
export const COOCCURRENCE_TTL_SECONDS = 48 * 60 * 60
export const DAILY_MIX_TTL_SECONDS = 24 * 60 * 60
export const FLUSH_INTERVAL_MS = 30_000

export const ACTIVITY_JOBS = {
  RECORD_PLAY: 'record-play',
  FLUSH_PLAYS: 'flush-plays',
  ROLLUP_MONTHLY_LISTENERS: 'rollup-monthly-listeners',
  BUILD_COOCCURRENCE: 'build-cooccurrence',
} as const

export const TIME_RANGES = ['short', 'medium', 'long'] as const
export type TimeRange = (typeof TIME_RANGES)[number]

export interface PlayEventJobData {
  userId: string
  trackId: string
  artistId: string
  durationMs: number
  msPlayed: number
  reason: string
  contextType: ContextType | null
  contextId: string | null
  playedAt: string
}

export function formatDayKey(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}${month}${day}`
}

export function getRecentDayKeys(days: number, now = new Date()): string[] {
  const keys: string[] = []
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i))
    keys.push(formatDayKey(d))
  }
  return keys
}

export function computeQualificationThresholdMs(durationMs: number): number {
  return durationMs > 0 ? Math.min(QUALIFIED_PLAY_MIN_MS, Math.floor(durationMs * 0.8)) : QUALIFIED_PLAY_MIN_MS
}

export function getRangeStartDate(range: TimeRange, now = new Date()): Date | null {
  if (range === 'long') return null
  const days = range === 'short' ? 28 : 180
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
}
