import { DatabaseService } from '@app/database'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { AlbumStatus, AlbumType, Role, TrackStatus } from 'generated/prisma/enums'
import {
  AlbumNotFoundError,
  AlbumNotPublishableError,
  DuplicateAlbumSlugError,
  InvalidReferenceError,
} from '../utils/errors'
import { AlbumsService } from './albums.service'

describe('AlbumsService', () => {
  let db: DeepMockProxy<DatabaseService>
  let service: AlbumsService

  const admin = { id: 'admin_1', role: Role.admin }
  const listener = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    service = new AlbumsService(db)
  })

  it('validates genres and catches duplicate album slug on create()', async () => {
    db.artist.findUnique.mockResolvedValue({ id: 'art_1' } as any)
    db.genre.findMany.mockResolvedValue([{ id: 'g1' }] as any)

    await expect(
      service.create({ artistId: 'art_1', title: 'Discovery', genreIds: ['g1', 'missing'] }, admin),
    ).rejects.toThrow(InvalidReferenceError)

    db.genre.findMany.mockResolvedValue([{ id: 'g1' }] as any)
    db.album.create.mockRejectedValue({ code: 'P2002' })
    await expect(
      service.create({ artistId: 'art_1', title: 'Discovery', type: AlbumType.album, genreIds: ['g1'] }, admin),
    ).rejects.toThrow(DuplicateAlbumSlugError)
  })

  it('hides draft albums from normal users while showing all tracks to staff', async () => {
    const draftAlbum = {
      id: 'alb_1',
      title: 'Draft LP',
      status: AlbumStatus.draft,
      artist: { id: 'art_1', name: 'Artist', slug: 'artist', avatar: null },
      genres: [{ genre: { id: 'g1', name: 'Pop', slug: 'pop' } }],
      savedBy: [],
      tracks: [
        { id: 't1', status: TrackStatus.pending, playCount: BigInt(0), likedBy: [], artists: [] },
        { id: 't2', status: TrackStatus.ready, playCount: BigInt(5), likedBy: [{ userId: 'admin_1' }], artists: [] },
      ],
    }

    db.album.findUnique.mockResolvedValue(draftAlbum as any)

    await expect(service.byId('alb_1', listener)).rejects.toThrow(AlbumNotFoundError)

    const staffView = await service.byId('alb_1', admin)
    expect(staffView.tracks).toHaveLength(2)
    expect(staffView.tracks[1].playCount).toBe(5)
    expect(staffView.tracks[1].isLiked).toBe(true)
  })

  it('rejects publishing empty albums or albums with non-ready tracks', async () => {
    db.album.findUnique.mockResolvedValueOnce({
      id: 'alb_1',
      uploadedById: 'admin_1',
      publishedAt: null,
      tracks: [],
    } as any)

    await expect(service.publish('alb_1', admin)).rejects.toThrow(AlbumNotPublishableError)

    db.album.findUnique.mockResolvedValueOnce({
      id: 'alb_1',
      uploadedById: 'admin_1',
      publishedAt: null,
      tracks: [{ id: 't1', status: TrackStatus.processing, durationMs: 120_000 }],
    } as any)

    await expect(service.publish('alb_1', admin)).rejects.toThrow(AlbumNotPublishableError)
  })

  it('publishes album and computes trackCount + durationMs', async () => {
    db.album.findUnique.mockResolvedValue({
      id: 'alb_1',
      uploadedById: 'admin_1',
      publishedAt: null,
      tracks: [
        { id: 't1', status: TrackStatus.ready, durationMs: 180_000 },
        { id: 't2', status: TrackStatus.ready, durationMs: 220_000 },
      ],
    } as any)
    db.album.update.mockResolvedValue({
      id: 'alb_1',
      status: AlbumStatus.published,
      trackCount: 2,
      durationMs: 400_000,
    } as any)

    const published = await service.publish('alb_1', admin)
    expect(published.status).toBe(AlbumStatus.published)
    expect(db.album.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: AlbumStatus.published,
          trackCount: 2,
          durationMs: 400_000,
        }),
      }),
    )
  })
})
