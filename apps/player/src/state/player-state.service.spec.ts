import { DatabaseService } from '@app/database'
import { REALTIME_CHANNEL } from '@app/utils'
import { ContextType, Role } from 'generated/prisma/enums'
import Redis from 'ioredis'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { StreamService } from '../stream/stream.service'
import { NoActiveTrackError } from '../utils/errors'
import { PlayerStateService, computeCurrentPosition } from './player-state.service'

describe('PlayerStateService', () => {
  let db: DeepMockProxy<DatabaseService>
  let streamService: jest.Mocked<StreamService>
  let redis: jest.Mocked<Redis>
  let service: PlayerStateService

  const user = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    streamService = {
      assertStreamableTrack: jest.fn().mockResolvedValue({
        id: 'trk_1',
        durationMs: 180_000,
        loudness: -12,
        hlsPath: 'tracks/trk_1/master.m3u8',
        peaksPath: null,
      }),
    } as unknown as jest.Mocked<StreamService>
    redis = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1),
      rpush: jest.fn().mockResolvedValue(1),
      lpush: jest.fn().mockResolvedValue(1),
      lpop: jest.fn().mockResolvedValue(null),
      ltrim: jest.fn().mockResolvedValue('OK'),
      lrange: jest.fn().mockResolvedValue([]),
      expire: jest.fn().mockResolvedValue(1),
      publish: jest.fn().mockResolvedValue(1),
      hgetall: jest.fn().mockResolvedValue({}),
    } as unknown as jest.Mocked<Redis>

    service = new PlayerStateService(db, streamService, redis)
  })

  it('computes live elapsed position when playing and clamps to track duration', () => {
    const pos = computeCurrentPosition(
      {
        deviceId: 'dev_1',
        trackId: 'trk_1',
        contextType: null,
        contextId: null,
        positionMs: 10_000,
        startedAt: 100_000,
        isPlaying: true,
        shuffle: false,
        repeat: 'off',
        volume: 100,
        updatedAt: 100_000,
      },
      125_000,
      30_000,
    )
    expect(pos).toBe(30_000)
  })

  it('starts playback, replaces queue, and publishes player:state', async () => {
    redis.lrange.mockResolvedValue(['trk_2', 'trk_3'])

    const res = await service.play(
      {
        trackId: 'trk_1',
        contextType: ContextType.album,
        contextId: 'alb_1',
        deviceId: 'web_1',
        queue: ['trk_2', 'trk_3'],
      },
      user,
    )

    expect(res.state.trackId).toBe('trk_1')
    expect(res.state.isPlaying).toBe(true)
    expect(res.queue).toEqual(['trk_2', 'trk_3'])
    expect(redis.rpush).toHaveBeenCalledWith('player:queue:user_1', 'trk_2', 'trk_3')
    expect(redis.publish).toHaveBeenCalledWith(REALTIME_CHANNEL, expect.stringContaining('"event":"player:state"'))
  })

  it('throws NoActiveTrackError when resuming without an active track', async () => {
    await expect(service.play({}, user)).rejects.toThrow(NoActiveTrackError)
  })

  it('pauses playback with computed positionMs and supports next() from queue', async () => {
    const now = Date.now()
    redis.get.mockResolvedValue(
      JSON.stringify({
        deviceId: 'web_1',
        trackId: 'trk_1',
        positionMs: 5000,
        startedAt: now - 2000,
        isPlaying: true,
        repeat: 'off',
      }),
    )

    const paused = await service.pause(user)
    expect(paused.state.isPlaying).toBe(false)
    expect(paused.state.positionMs).toBeGreaterThanOrEqual(7000)

    ;(redis.lpop as jest.Mock).mockResolvedValueOnce('trk_2')
    const skipped = await service.next(user)
    expect(skipped.state.trackId).toBe('trk_2')
    expect(skipped.state.isPlaying).toBe(true)
    expect(redis.lpush).toHaveBeenCalledWith('player:history:user_1', 'trk_1')
  })

  it('restarts current track on previous() if elapsed > 3s, else pops history', async () => {
    const now = Date.now()
    redis.get.mockResolvedValueOnce(
      JSON.stringify({ trackId: 'trk_2', positionMs: 5000, startedAt: now, isPlaying: false }),
    )
    const restarted = await service.previous(user)
    expect(restarted.state.trackId).toBe('trk_2')
    expect(restarted.state.positionMs).toBe(0)

    redis.get.mockResolvedValueOnce(
      JSON.stringify({ trackId: 'trk_2', positionMs: 1000, startedAt: now, isPlaying: false }),
    )
    ;(redis.lpop as jest.Mock).mockResolvedValueOnce('trk_1')
    const back = await service.previous(user)
    expect(back.state.trackId).toBe('trk_1')
    expect(redis.lpush).toHaveBeenCalledWith('player:queue:user_1', 'trk_2')
  })

  it('filters stale devices and marks active device in getDevices()', async () => {
    const now = Date.now()
    redis.get.mockResolvedValue(JSON.stringify({ deviceId: 'dev_1' }))
    redis.hgetall.mockResolvedValue({
      dev_1: JSON.stringify({ id: 'dev_1', name: 'MacBook', lastSeenAt: now - 5000 }),
      dev_2: JSON.stringify({ id: 'dev_2', name: 'Old Phone', lastSeenAt: now - 300_000 }),
    })

    const devices = await service.getDevices(user)
    expect(devices).toHaveLength(1)
    expect(devices[0]).toEqual(expect.objectContaining({ id: 'dev_1', isActive: true }))
  })
})
