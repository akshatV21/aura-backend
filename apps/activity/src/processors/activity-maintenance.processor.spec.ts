import { DatabaseService } from '@app/database'
import { Job } from 'bullmq'
import Redis from 'ioredis'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { RecommendationsService } from '../recommendations/recommendations.service'
import { ACTIVITY_JOBS, LISTENERS_ACTIVE_ARTISTS_KEY, PLAYS_BUFFER_KEY } from '../utils/constants'
import { ActivityMaintenanceProcessor } from './activity-maintenance.processor'

describe('ActivityMaintenanceProcessor', () => {
  let db: DeepMockProxy<DatabaseService>
  let redis: jest.Mocked<Redis>
  let recommendations: jest.Mocked<RecommendationsService>
  let processor: ActivityMaintenanceProcessor

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    redis = {
      rename: jest.fn().mockResolvedValue('OK'),
      hgetall: jest.fn().mockResolvedValue({}),
      del: jest.fn().mockResolvedValue(1),
      hincrby: jest.fn().mockResolvedValue(1),
      smembers: jest.fn().mockResolvedValue([]),
      pfcount: jest.fn().mockResolvedValue(0),
      srem: jest.fn().mockResolvedValue(1),
    } as unknown as jest.Mocked<Redis>
    recommendations = {
      rebuildCoOccurrence: jest.fn().mockResolvedValue({ indexedTracks: 5 }),
    } as unknown as jest.Mocked<RecommendationsService>
    processor = new ActivityMaintenanceProcessor(db, redis, recommendations)
  })

  it('treats missing buffer key on flush as clean no-op', async () => {
    redis.rename.mockRejectedValue(new Error('ERR no such key'))

    const res = await processor.process({ id: '1', name: ACTIVITY_JOBS.FLUSH_PLAYS } as Job)
    expect(res).toEqual({ flushedTracks: 0, totalPlays: 0 })
    expect(db.$executeRaw).not.toHaveBeenCalled()
  })

  it('flushes buffered play counts in a single batched update and deletes temp key', async () => {
    redis.hgetall.mockResolvedValue({ trk_1: '5', trk_2: '2' })
    db.$executeRaw.mockResolvedValue(2)

    const res = await processor.process({ id: '99', name: ACTIVITY_JOBS.FLUSH_PLAYS } as Job)

    expect(res).toEqual({ flushedTracks: 2, totalPlays: 7 })
    expect(redis.rename).toHaveBeenCalledWith(PLAYS_BUFFER_KEY, `${PLAYS_BUFFER_KEY}:flushing:99`)
    expect(db.$executeRaw).toHaveBeenCalledTimes(1)
    expect(redis.del).toHaveBeenCalledWith(`${PLAYS_BUFFER_KEY}:flushing:99`)
  })

  it('restores buffered counts back to Redis and rethrows when DB flush fails', async () => {
    redis.hgetall.mockResolvedValue({ trk_1: '3', trk_2: '4' })
    db.$executeRaw.mockRejectedValue(new Error('Connection reset'))

    await expect(processor.process({ id: '100', name: ACTIVITY_JOBS.FLUSH_PLAYS } as Job)).rejects.toThrow(
      'Connection reset',
    )

    expect(redis.hincrby).toHaveBeenCalledWith(PLAYS_BUFFER_KEY, 'trk_1', 3)
    expect(redis.hincrby).toHaveBeenCalledWith(PLAYS_BUFFER_KEY, 'trk_2', 4)
    expect(redis.del).toHaveBeenCalledWith(`${PLAYS_BUFFER_KEY}:flushing:100`)
  })

  it('rolls up 28-day HyperLogLog monthly listeners and prunes zero-listener artists', async () => {
    redis.smembers.mockResolvedValue(['art_1', 'art_2'])
    redis.pfcount.mockResolvedValueOnce(42).mockResolvedValueOnce(0)
    db.artist.updateMany.mockResolvedValue({ count: 1 })

    const res = await processor.process({ id: '101', name: ACTIVITY_JOBS.ROLLUP_MONTHLY_LISTENERS } as Job)

    expect(res).toEqual({ updatedArtists: 2 })
    expect(redis.pfcount.mock.calls[0]).toHaveLength(28)
    expect(db.artist.updateMany).toHaveBeenCalledWith({
      where: { id: 'art_1' },
      data: { monthlyListeners: 42 },
    })
    expect(redis.srem).toHaveBeenCalledWith(LISTENERS_ACTIVE_ARTISTS_KEY, 'art_2')
  })
})
