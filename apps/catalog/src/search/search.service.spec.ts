import { DatabaseService } from '@app/database'
import { Role } from 'generated/prisma/enums'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { SearchService } from './search.service'

describe('SearchService', () => {
  let db: DeepMockProxy<DatabaseService>
  let service: SearchService

  const user = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    service = new SearchService(db)
  })

  it('searches all four categories in parallel when type=all and preserves SQL rank order', async () => {
    db.$queryRaw
      .mockResolvedValueOnce([{ id: 'trk_2' }, { id: 'trk_1' }])
      .mockResolvedValueOnce([{ id: 'art_1' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])

    db.track.findMany.mockResolvedValue([
      { id: 'trk_1', title: 'Around the World', playCount: BigInt(50), likedBy: [], artists: [], album: {} },
      {
        id: 'trk_2',
        title: 'One More Time',
        playCount: BigInt(120),
        likedBy: [{ userId: 'user_1' }],
        artists: [],
        album: {},
      },
    ] as any)
    db.artist.findMany.mockResolvedValue([{ id: 'art_1', name: 'Daft Punk' }] as any)

    const res = await service.search({ q: 'daft' }, user)

    expect(res.tracks?.map(t => t.id)).toEqual(['trk_2', 'trk_1'])
    expect(res.tracks?.[0].playCount).toBe(120)
    expect(res.tracks?.[0].isLiked).toBe(true)
    expect(res.artists).toEqual([{ id: 'art_1', name: 'Daft Punk' }])
    expect(res.albums).toEqual([])
    expect(res.playlists).toEqual([])
  })

  it('computes nextOffset when single-type search returns limit + 1 rows', async () => {
    db.$queryRaw.mockResolvedValue([{ id: 'alb_3' }, { id: 'alb_2' }, { id: 'alb_1' }])
    db.album.findMany.mockResolvedValue([
      { id: 'alb_1', title: 'Homework' },
      { id: 'alb_2', title: 'Discovery' },
      { id: 'alb_3', title: 'Random Access Memories' },
    ] as any)

    const res = await service.search({ q: 'daft', type: 'albums', limit: 2, offset: 0 }, user)

    expect(res.albums?.map(a => a.id)).toEqual(['alb_3', 'alb_2'])
    expect(res.nextOffset).toBe(2)
  })
})
