import { DatabaseService } from '@app/database'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { Role } from 'generated/prisma/enums'
import { ArtistNotFoundError, DuplicateArtistSlugError, ForbiddenCatalogActionError } from '../utils/errors'
import { ArtistsService } from './artists.service'

describe('ArtistsService', () => {
  let db: DeepMockProxy<DatabaseService>
  let service: ArtistsService

  const admin = { id: 'admin_1', role: Role.admin }
  const uploaderA = { id: 'up_a', role: Role.uploader }
  const uploaderB = { id: 'up_b', role: Role.uploader }
  const listener = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    service = new ArtistsService(db)
  })

  it('derives slug on create and maps P2002 to DuplicateArtistSlugError', async () => {
    db.artist.create.mockResolvedValue({ id: 'art_1', name: 'Daft Punk', slug: 'daft-punk' } as any)

    const res = await service.create({ name: 'Daft Punk' }, uploaderA)
    expect(res.slug).toBe('daft-punk')
    expect(db.artist.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ slug: 'daft-punk', uploadedById: 'up_a' }) }),
    )

    db.artist.create.mockRejectedValue({ code: 'P2002' })
    await expect(service.create({ name: 'Daft Punk' }, uploaderA)).rejects.toThrow(DuplicateArtistSlugError)
  })

  it('blocks uploader from editing another uploader artist while allowing admin', async () => {
    db.artist.findUnique.mockResolvedValue({ id: 'art_1', uploadedById: 'up_a' } as any)

    await expect(service.update('art_1', { bio: 'New bio' }, uploaderB)).rejects.toThrow(ForbiddenCatalogActionError)

    db.artist.update.mockResolvedValue({ id: 'art_1', bio: 'New bio' } as any)
    const updated = await service.update('art_1', { bio: 'New bio' }, admin)
    expect(updated.bio).toBe('New bio')
  })

  it('returns artist bySlug with isFollowing flag and throws 404 when missing', async () => {
    db.artist.findUnique.mockResolvedValueOnce(null)
    await expect(service.bySlug('unknown', listener)).rejects.toThrow(ArtistNotFoundError)

    db.artist.findUnique.mockResolvedValueOnce({
      id: 'art_1',
      name: 'Daft Punk',
      slug: 'daft-punk',
      followers: [{ userId: 'user_1' }],
      albums: [],
    } as any)

    const artist = await service.bySlug('Daft-Punk', listener)
    expect(artist.isFollowing).toBe(true)
    expect((artist as any).followers).toBeUndefined()
  })

  it('serializes BigInt playCount and computes isLiked in topTracks()', async () => {
    db.artist.findUnique.mockResolvedValue({ id: 'art_1' } as any)
    db.track.findMany.mockResolvedValue([
      {
        id: 'trk_1',
        title: 'One More Time',
        playCount: BigInt(4200),
        likedBy: [{ userId: 'user_1' }],
        artists: [],
        album: { id: 'alb_1' },
      },
    ] as any)

    const tracks = await service.topTracks('art_1', listener)
    expect(tracks[0].playCount).toBe(4200)
    expect(typeof tracks[0].playCount).toBe('number')
    expect(tracks[0].isLiked).toBe(true)
  })
})
