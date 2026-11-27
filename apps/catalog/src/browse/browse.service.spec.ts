import { DatabaseService } from '@app/database'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { GenreNotFoundError } from '../utils/errors'
import { BrowseService } from './browse.service'

describe('BrowseService', () => {
  let db: DeepMockProxy<DatabaseService>
  let service: BrowseService

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    service = new BrowseService(db)
  })

  it('cursor-paginates new releases', async () => {
    db.album.findMany.mockResolvedValue([
      { id: 'alb_1', title: 'A' },
      { id: 'alb_2', title: 'B' },
      { id: 'alb_3', title: 'C' },
    ] as any)

    const res = await service.newReleases({ limit: 2 })
    expect(res.albums).toHaveLength(2)
    expect(res.cursor).toBe('alb_3')
  })

  it('throws GenreNotFoundError for unknown genre slug and returns albums for valid slug', async () => {
    db.genre.findUnique.mockResolvedValueOnce(null)
    await expect(service.byGenre('missing', {})).rejects.toThrow(GenreNotFoundError)

    db.genre.findUnique.mockResolvedValueOnce({ id: 'g1', name: 'Jazz', slug: 'jazz' })
    db.album.findMany.mockResolvedValueOnce([{ id: 'alb_1', title: 'Kind of Blue' }] as any)

    const res = await service.byGenre('Jazz', { limit: 10 })
    expect(res.genre.slug).toBe('jazz')
    expect(res.albums).toHaveLength(1)
    expect(res.cursor).toBeNull()
  })
})
