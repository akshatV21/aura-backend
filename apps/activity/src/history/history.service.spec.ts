import { DatabaseService } from '@app/database'
import { ContextType, Role } from 'generated/prisma/enums'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { InvalidCursorError } from '../utils/errors'
import { HistoryService } from './history.service'

describe('HistoryService', () => {
  let db: DeepMockProxy<DatabaseService>
  let service: HistoryService

  const user = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    service = new HistoryService(db)
  })

  it('rejects non-numeric cursors and serializes BigInt play ids and playCount', async () => {
    await expect(service.recentlyPlayed({ cursor: 'not-a-bigint' }, user)).rejects.toThrow(InvalidCursorError)

    const playedAt = new Date('2026-11-26T10:00:00Z')
    db.play.findMany.mockResolvedValue([
      {
        id: BigInt(10),
        msPlayed: 45_000,
        counted: true,
        contextType: ContextType.album,
        contextId: 'alb_1',
        playedAt,
        track: { id: 'trk_1', title: 'Track 1', playCount: BigInt(7), album: {}, artists: [] },
      },
      {
        id: BigInt(9),
        msPlayed: 12_000,
        counted: false,
        contextType: null,
        contextId: null,
        playedAt,
        track: { id: 'trk_2', title: 'Track 2', playCount: BigInt(3), album: {}, artists: [] },
      },
    ] as any)

    const res = await service.recentlyPlayed({ limit: 1 }, user)
    expect(res.cursor).toBe('9')
    expect(res.plays).toHaveLength(1)
    expect(res.plays[0].id).toBe('10')
    expect(res.plays[0].track.playCount).toBe(7)
  })

  it('preserves ranked order in topTracks()', async () => {
    ;(db.play.groupBy as jest.Mock).mockResolvedValue([
      { trackId: 'trk_2', _count: { id: 9 }, _sum: { msPlayed: 900_000 } },
      { trackId: 'trk_1', _count: { id: 4 }, _sum: { msPlayed: 400_000 } },
    ])

    db.track.findMany.mockResolvedValue([
      { id: 'trk_1', title: 'One', playCount: BigInt(10), album: {}, artists: [] },
      { id: 'trk_2', title: 'Two', playCount: BigInt(25), album: {}, artists: [] },
    ] as any)

    const top = await service.topTracks({ range: 'short', limit: 10 }, user)
    expect(top.map(item => item.track.id)).toEqual(['trk_2', 'trk_1'])
    expect(top[0].playCount).toBe(9)
    expect(top[0].track.playCount).toBe(25)
  })
})
