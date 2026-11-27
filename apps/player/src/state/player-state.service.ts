import { Inject, Injectable, Logger } from '@nestjs/common'
import { DatabaseService } from '@app/database'
import { REALTIME_CHANNEL, User, safeEmit } from '@app/utils'
import Redis from 'ioredis'
import { StreamService } from '../stream/stream.service'
import {
  DEFAULT_REDIS_TOKEN,
  DEVICE_STALE_MS,
  MAX_HISTORY_LENGTH,
  PLAYER_STATE_TTL_SECONDS,
  PREVIOUS_RESTART_THRESHOLD_MS,
  PlayerState,
  RepeatMode,
} from '../utils/constants'
import { NoActiveTrackError } from '../utils/errors'
import { PlayDto } from './dtos/play.dto'
import { TransferDto } from './dtos/transfer.dto'

export function computeCurrentPosition(state: PlayerState, now = Date.now(), durationMs?: number | null): number {
  const raw = state.isPlaying ? state.positionMs + Math.max(0, now - state.startedAt) : state.positionMs
  const nonNegative = Math.max(0, raw)
  if (durationMs !== undefined && durationMs !== null) {
    return Math.min(nonNegative, durationMs)
  }
  return nonNegative
}

interface StoredDevice {
  id: string
  name?: string
  type?: string
  lastSeenAt: number
}

@Injectable()
export class PlayerStateService {
  private readonly logger = new Logger(PlayerStateService.name)

  constructor(
    private readonly db: DatabaseService,
    private readonly streamService: StreamService,
    @Inject(DEFAULT_REDIS_TOKEN) private readonly redis: Redis,
  ) {}

  async getState(user: User) {
    const state = await this.loadState(user.id)
    const queue = await this.redis.lrange(this.queueKey(user.id), 0, -1)

    let durationMs: number | null = null
    if (state.trackId) {
      const track = await this.db.track.findUnique({
        where: { id: state.trackId },
        select: { durationMs: true },
      })
      durationMs = track?.durationMs ?? null
    }

    const positionMs = computeCurrentPosition(state, Date.now(), durationMs)
    return {
      state: { ...state, positionMs },
      queue,
    }
  }

  async play(data: PlayDto, user: User) {
    const state = await this.loadState(user.id)
    const now = Date.now()

    if (data.trackId) {
      const track = await this.streamService.assertStreamableTrack(data.trackId, user)

      if (state.trackId && state.trackId !== data.trackId) {
        await this.pushHistory(user.id, state.trackId)
      }

      const clampedPosition =
        track.durationMs !== null ? Math.min(data.positionMs ?? 0, track.durationMs) : (data.positionMs ?? 0)

      state.trackId = data.trackId
      state.contextType = data.contextType ?? null
      state.contextId = data.contextId ?? null
      state.positionMs = clampedPosition
      state.startedAt = now
      state.isPlaying = true
      if (data.deviceId !== undefined) state.deviceId = data.deviceId
      state.updatedAt = now

      if (data.queue !== undefined) {
        const qKey = this.queueKey(user.id)
        await this.redis.del(qKey)
        if (data.queue.length > 0) {
          await this.redis.rpush(qKey, ...data.queue)
          await this.redis.expire(qKey, PLAYER_STATE_TTL_SECONDS)
        }
      }
    } else {
      if (!state.trackId) throw new NoActiveTrackError()

      if (data.positionMs !== undefined) {
        state.positionMs = data.positionMs
      } else {
        state.positionMs = computeCurrentPosition(state, now)
      }
      state.startedAt = now
      state.isPlaying = true
      if (data.deviceId !== undefined) state.deviceId = data.deviceId
      state.updatedAt = now
    }

    return this.saveAndBroadcast(user.id, state)
  }

  async pause(user: User) {
    const state = await this.loadState(user.id)
    const now = Date.now()

    state.positionMs = computeCurrentPosition(state, now)
    state.startedAt = now
    state.isPlaying = false
    state.updatedAt = now

    return this.saveAndBroadcast(user.id, state)
  }

  async seek(positionMs: number, user: User) {
    const state = await this.loadState(user.id)
    if (!state.trackId) throw new NoActiveTrackError()

    const track = await this.db.track.findUnique({
      where: { id: state.trackId },
      select: { durationMs: true },
    })

    const now = Date.now()
    const clamped =
      track?.durationMs !== undefined && track.durationMs !== null ? Math.min(positionMs, track.durationMs) : positionMs

    state.positionMs = clamped
    state.startedAt = now
    state.updatedAt = now

    return this.saveAndBroadcast(user.id, state)
  }

  async next(user: User) {
    const state = await this.loadState(user.id)
    const now = Date.now()

    if (state.repeat === 'track' && state.trackId) {
      state.positionMs = 0
      state.startedAt = now
      state.isPlaying = true
      state.updatedAt = now
      return this.saveAndBroadcast(user.id, state)
    }

    const nextTrackId = await this.redis.lpop(this.queueKey(user.id))
    if (nextTrackId) {
      if (state.trackId) {
        await this.pushHistory(user.id, state.trackId)
      }
      state.trackId = nextTrackId
      state.positionMs = 0
      state.startedAt = now
      state.isPlaying = true
    } else {
      state.isPlaying = false
      state.positionMs = 0
      state.startedAt = now
    }

    state.updatedAt = now
    return this.saveAndBroadcast(user.id, state)
  }

  async previous(user: User) {
    const state = await this.loadState(user.id)
    const now = Date.now()
    const elapsed = computeCurrentPosition(state, now)

    if (state.trackId && elapsed > PREVIOUS_RESTART_THRESHOLD_MS) {
      state.positionMs = 0
      state.startedAt = now
      state.updatedAt = now
      return this.saveAndBroadcast(user.id, state)
    }

    const prevTrackId = await this.redis.lpop(this.historyKey(user.id))
    if (prevTrackId) {
      if (state.trackId) {
        const qKey = this.queueKey(user.id)
        await this.redis.lpush(qKey, state.trackId)
        await this.redis.expire(qKey, PLAYER_STATE_TTL_SECONDS)
      }
      state.trackId = prevTrackId
      state.positionMs = 0
      state.startedAt = now
      state.isPlaying = true
    } else if (state.trackId) {
      state.positionMs = 0
      state.startedAt = now
    } else {
      throw new NoActiveTrackError()
    }

    state.updatedAt = now
    return this.saveAndBroadcast(user.id, state)
  }

  async setShuffle(shuffle: boolean, user: User) {
    const state = await this.loadState(user.id)
    state.shuffle = shuffle
    state.updatedAt = Date.now()
    return this.saveAndBroadcast(user.id, state)
  }

  async setRepeat(repeat: RepeatMode, user: User) {
    const state = await this.loadState(user.id)
    state.repeat = repeat
    state.updatedAt = Date.now()
    return this.saveAndBroadcast(user.id, state)
  }

  async setVolume(volume: number, user: User) {
    const state = await this.loadState(user.id)
    state.volume = volume
    state.updatedAt = Date.now()
    return this.saveAndBroadcast(user.id, state)
  }

  async transfer(data: TransferDto, user: User) {
    const state = await this.loadState(user.id)
    const now = Date.now()

    state.positionMs = computeCurrentPosition(state, now)
    state.startedAt = now
    state.deviceId = data.deviceId
    if (data.play !== undefined && state.trackId) {
      state.isPlaying = data.play
    }
    state.updatedAt = now

    return this.saveAndBroadcast(user.id, state)
  }

  async addToQueue(trackId: string, user: User) {
    await this.streamService.assertStreamableTrack(trackId, user)

    const qKey = this.queueKey(user.id)
    await this.redis.rpush(qKey, trackId)
    await this.redis.expire(qKey, PLAYER_STATE_TTL_SECONDS)

    const state = await this.loadState(user.id)
    return this.broadcastCurrent(user.id, state)
  }

  async clearQueue(user: User) {
    await this.redis.del(this.queueKey(user.id))

    const state = await this.loadState(user.id)
    return this.broadcastCurrent(user.id, state)
  }

  async getDevices(user: User) {
    const [state, rawDevices] = await Promise.all([
      this.loadState(user.id),
      this.redis.hgetall(this.devicesKey(user.id)),
    ])

    const now = Date.now()
    const devices: Array<StoredDevice & { isActive: boolean }> = []

    for (const raw of Object.values(rawDevices)) {
      try {
        const parsed = JSON.parse(raw) as StoredDevice
        if (now - parsed.lastSeenAt <= DEVICE_STALE_MS) {
          devices.push({ ...parsed, isActive: parsed.id === state.deviceId })
        }
      } catch {
        continue
      }
    }

    return devices
  }

  private async loadState(userId: string): Promise<PlayerState> {
    const raw = await this.redis.get(this.stateKey(userId))
    if (!raw) return this.defaultState()

    try {
      return { ...this.defaultState(), ...(JSON.parse(raw) as Partial<PlayerState>) }
    } catch {
      return this.defaultState()
    }
  }

  private async saveAndBroadcast(userId: string, state: PlayerState) {
    await this.redis.set(this.stateKey(userId), JSON.stringify(state), 'EX', PLAYER_STATE_TTL_SECONDS)
    return this.broadcastCurrent(userId, state)
  }

  private async broadcastCurrent(userId: string, state: PlayerState) {
    const queue = await this.redis.lrange(this.queueKey(userId), 0, -1)
    const payload = JSON.stringify({
      userId,
      event: 'player:state',
      data: { state, queue },
    })
    safeEmit(this.redis.publish(REALTIME_CHANNEL, payload), this.logger, `player:state ${userId}`)
    return { state, queue }
  }

  private async pushHistory(userId: string, trackId: string) {
    const key = this.historyKey(userId)
    await this.redis.lpush(key, trackId)
    await this.redis.ltrim(key, 0, MAX_HISTORY_LENGTH - 1)
    await this.redis.expire(key, PLAYER_STATE_TTL_SECONDS)
  }

  private defaultState(): PlayerState {
    return {
      deviceId: null,
      trackId: null,
      contextType: null,
      contextId: null,
      positionMs: 0,
      startedAt: 0,
      isPlaying: false,
      shuffle: false,
      repeat: 'off',
      volume: 100,
      updatedAt: 0,
    }
  }

  private stateKey(userId: string) {
    return `player:state:${userId}`
  }

  private queueKey(userId: string) {
    return `player:queue:${userId}`
  }

  private historyKey(userId: string) {
    return `player:history:${userId}`
  }

  private devicesKey(userId: string) {
    return `devices:${userId}`
  }
}
