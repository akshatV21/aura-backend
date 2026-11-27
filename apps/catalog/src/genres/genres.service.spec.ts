import { DatabaseService } from '@app/database'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { DuplicateGenreError, GenreNotFoundError } from '../utils/errors'
import { GenresService } from './genres.service'

describe('GenresService', () => {
  let db: DeepMockProxy<DatabaseService>
  let service: GenresService

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    service = new GenresService(db)
  })

  it('lists genres ordered by name', async () => {
    db.genre.findMany.mockResolvedValue([{ id: 'g1', name: 'Ambient', slug: 'ambient' }])

    const res = await service.list()
    expect(res).toEqual([{ id: 'g1', name: 'Ambient', slug: 'ambient' }])
  })

  it('creates genre with derived slug and handles P2002 conflict', async () => {
    db.genre.create.mockResolvedValue({ id: 'g1', name: 'Synth Pop', slug: 'synth-pop' })

    const created = await service.create({ name: 'Synth Pop' })
    expect(created.slug).toBe('synth-pop')
    expect(db.genre.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: 'Synth Pop', slug: 'synth-pop' } }),
    )

    db.genre.create.mockRejectedValue({ code: 'P2002' })
    await expect(service.create({ name: 'Synth Pop' })).rejects.toThrow(DuplicateGenreError)
  })

  it('throws GenreNotFoundError when deleting missing genre', async () => {
    db.genre.delete.mockRejectedValue({ code: 'P2025' })
    await expect(service.delete('missing')).rejects.toThrow(GenreNotFoundError)
  })
})
