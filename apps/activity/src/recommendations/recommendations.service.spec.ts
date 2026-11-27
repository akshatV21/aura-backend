import { NotFoundException } from '@nestjs/common'
import { DatabaseService } from '@app/database'
import { AlbumStatus, Role, TrackStatus } from 'generated/prisma/enums'
import Redis from 'ioredis'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { RecommendationsService } from './recommendations.service'

describe('RecommendationsService', () => {
  let db: DeepMockProxy<DatabaseService>
  let redis: jest.Mocked<Redis>
  let service: RecommendationsService

  const user = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    redis = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue('OK'),
      mget: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<Redis>
    service = new RecommendationsService(db, redis)
  })

  it('returns cached daily mix without querying plays on Redis hit', async () => {
    redis.get.mockResolvedValueOnce(JSON.stringify(['trk_2', 'trk_1']))
    db.track.findMany.mockResolvedValue([
      { id: 'trk_1', title: 'One', playCount: BigInt(10), album: {}, artists: [] },
      { id: 'trk_2', title: 'Two', playCount: BigInt(20), album: {}, artists: [] },
    ] as any)

    const res = await service.dailyMix(user, 10)
    expect(res.tracks.map(t => t.id)).toEqual(['trk_2', 'trk_1'])
    expect(db.play.findMany).not.toHaveBeenCalled()
  })

  it('builds daily mix from seeds + co-occurrence neighbors + cold-start backfill and caches for 24h', async () => {
    db.play.findMany.mockResolvedValue([{ trackId: 'trk_seed' }] as any)
    db.likedTrack.findMany.mockResolvedValue([])
    redis.mget.mockResolvedValue([JSON.stringify([{ trackId: 'trk_neighbor', score: 0.9 }])])
    db.track.findMany.mockResolvedValueOnce([{ id: 'trk_popular' }] as any).mockResolvedValueOnce([
      { id: 'trk_seed', title: 'Seed', playCount: BigInt(1), album: {}, artists: [] },
      { id: 'trk_neighbor', title: 'Neighbor', playCount: BigInt(2), album: {}, artists: [] },
      { id: 'trk_popular', title: 'Popular', playCount: BigInt(99), album: {}, artists: [] },
    ] as any)

    const res = await service.dailyMix(user, 3)

    expect(res.tracks).toHaveLength(3)
    expect(redis.set).toHaveBeenCalledWith(
      expect.stringMatching(/^recs:daily-mix:user_1:\d{8}$/),
      expect.any(String),
      'EX',
      86_400,
    )
  })

  it('throws TrackNotFound when seed track for trackRadio is missing or draft', async () => {
    db.track.findUnique.mockResolvedValue({
      id: 'trk_1',
      status: TrackStatus.ready,
      album: { status: AlbumStatus.draft, artistId: 'art_1', genres: [] },
    } as any)

    await expect(service.trackRadio('trk_1', 10)).rejects.toThrow(NotFoundException)
  })
})
