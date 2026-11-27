import { DatabaseService } from '@app/database'
import Redis from 'ioredis'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { TRENDING_CACHE_TTL_SECONDS } from '../utils/constants'
import { ChartsService } from './charts.service'

describe('ChartsService', () => {
  let db: DeepMockProxy<DatabaseService>
  let redis: jest.Mocked<Redis>
  let service: ChartsService

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    redis = {
      exists: jest.fn().mockResolvedValue(0),
      zunionstore: jest.fn().mockResolvedValue(2),
      expire: jest.fn().mockResolvedValue(1),
      zrevrange: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<Redis>
    service = new ChartsService(db, redis)
  })

  it('unions daily trending keys on cache miss and hydrates ranked tracks', async () => {
    redis.zrevrange.mockResolvedValue(['trk_2', '15', 'trk_1', '8'])
    db.track.findMany.mockResolvedValue([
      { id: 'trk_1', title: 'One', playCount: BigInt(100), album: {}, artists: [] },
      { id: 'trk_2', title: 'Two', playCount: BigInt(50), album: {}, artists: [] },
    ] as any)

    const res = await service.trending({ days: 7, limit: 10 })

    expect(redis.zunionstore).toHaveBeenCalledTimes(1)
    expect(redis.zunionstore.mock.calls[0].slice(0, 2)).toEqual(['trending:merged:7d', 7])
    expect(redis.zunionstore.mock.calls[0]).toHaveLength(9)
    expect(redis.expire).toHaveBeenCalledWith('trending:merged:7d', TRENDING_CACHE_TTL_SECONDS)
    expect(res.map(r => `${r.track.id}:${r.trendingScore}`)).toEqual(['trk_2:15', 'trk_1:8'])
  })

  it('falls back to Postgres top playCount tracks when Redis trending is empty', async () => {
    db.track.findMany.mockResolvedValue([
      { id: 'trk_top', title: 'Top', playCount: BigInt(999), album: {}, artists: [] },
    ] as any)

    const res = await service.trending({})
    expect(res).toEqual([
      expect.objectContaining({
        trendingScore: 999,
        track: expect.objectContaining({ id: 'trk_top', playCount: 999 }),
      }),
    ])
  })
})
