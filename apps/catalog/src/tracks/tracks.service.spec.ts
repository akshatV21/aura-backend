import { DatabaseService } from '@app/database'
import { StorageService } from '@app/storage'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { AlbumStatus, ArtistRole, Role, TrackStatus } from 'generated/prisma/enums'
import { DuplicateTrackPositionError, InvalidReferenceError, TrackNotFoundError } from '../utils/errors'
import { TracksService } from './tracks.service'

describe('TracksService', () => {
  let db: DeepMockProxy<DatabaseService>
  let storage: jest.Mocked<StorageService>
  let service: TracksService

  const admin = { id: 'admin_1', role: Role.admin }
  const listener = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    storage = {
      delete: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<StorageService>
    service = new TracksService(db, storage)
  })

  it('defaults primary artist from album on create and handles P2002 track position conflict', async () => {
    db.album.findUnique.mockResolvedValue({ id: 'alb_1', artistId: 'art_1', uploadedById: 'admin_1' } as any)
    db.track.create.mockResolvedValue({
      id: 'trk_1',
      title: 'Intro',
      playCount: BigInt(0),
      artists: [],
    } as any)

    const created = await service.create('alb_1', { title: 'Intro', trackNumber: 1 }, admin)
    expect(created.playCount).toBe(0)
    expect(db.track.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          artists: { create: [{ artistId: 'art_1', role: ArtistRole.primary, order: 0 }] },
        }),
      }),
    )

    db.track.create.mockRejectedValue({ code: 'P2002' })
    await expect(service.create('alb_1', { title: 'Intro 2', trackNumber: 1 }, admin)).rejects.toThrow(
      DuplicateTrackPositionError,
    )
  })

  it('requires at least one primary artist when custom artists are provided', async () => {
    db.album.findUnique.mockResolvedValue({ id: 'alb_1', artistId: 'art_1', uploadedById: 'admin_1' } as any)

    await expect(
      service.create(
        'alb_1',
        { title: 'Feature Only', trackNumber: 2, artists: [{ artistId: 'art_2', role: ArtistRole.featured }] },
        admin,
      ),
    ).rejects.toThrow(InvalidReferenceError)
  })

  it('hides pending tracks from normal users and serializes playCount', async () => {
    db.track.findUnique.mockResolvedValueOnce({
      id: 'trk_1',
      status: TrackStatus.pending,
      playCount: BigInt(0),
      album: { status: AlbumStatus.published },
      artists: [],
      likedBy: [],
    } as any)

    await expect(service.byId('trk_1', listener)).rejects.toThrow(TrackNotFoundError)

    db.track.findUnique.mockResolvedValueOnce({
      id: 'trk_1',
      status: TrackStatus.ready,
      playCount: BigInt(99),
      album: { status: AlbumStatus.published },
      artists: [],
      likedBy: [{ userId: 'user_1' }],
    } as any)

    const track = await service.byId('trk_1', listener)
    expect(track.playCount).toBe(99)
    expect(track.isLiked).toBe(true)
  })

  it('recomputes album counts inside transaction when deleting a ready track', async () => {
    db.track.findUnique.mockResolvedValue({
      id: 'trk_1',
      albumId: 'alb_1',
      status: TrackStatus.ready,
      sourcePath: 'temp/trk_1.mp3',
      peaksPath: 'tracks/trk_1/peaks.json',
      uploadedById: 'admin_1',
      album: { uploadedById: 'admin_1' },
    } as any)

    const tx = mockDeep<DatabaseService>()
    tx.track.aggregate.mockResolvedValue({ _count: { id: 2 }, _sum: { durationMs: 360_000 } } as any)
    db.$transaction.mockImplementation((cb: any) => cb(tx))

    await service.delete('trk_1', admin)

    expect(tx.track.delete).toHaveBeenCalledWith({ where: { id: 'trk_1' } })
    expect(tx.album.update).toHaveBeenCalledWith({
      where: { id: 'alb_1' },
      data: { trackCount: 2, durationMs: 360_000 },
    })
    expect(storage.delete).toHaveBeenCalledTimes(2)
  })
})
