import { DatabaseService } from '@app/database'
import { AlbumStatus, Role, TrackStatus, Visibility } from 'generated/prisma/enums'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { AlbumNotFoundError, TrackNotFoundError } from '../utils/errors'
import { CollectionsService } from './collections.service'

describe('CollectionsService', () => {
  let db: DeepMockProxy<DatabaseService>
  let service: CollectionsService

  const user = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    service = new CollectionsService(db)
  })

  it('builds deduplicated sidebar sorted by recency with likedTracksCount', async () => {
    const t1 = new Date('2026-11-26T10:00:00Z')
    const t2 = new Date('2026-11-26T12:00:00Z')
    const t3 = new Date('2026-11-26T11:00:00Z')

    db.playlist.findMany.mockResolvedValue([
      { id: 'pl_1', name: 'Owned', visibility: Visibility.public, updatedAt: t1, owner: {} },
    ] as any)
    db.playlistCollaborator.findMany.mockResolvedValue([
      { createdAt: t2, playlist: { id: 'pl_1', name: 'Owned', updatedAt: t1, owner: {} } },
    ] as any)
    db.playlistFollow.findMany.mockResolvedValue([])
    db.savedAlbum.findMany.mockResolvedValue([{ createdAt: t2, album: { id: 'alb_1', title: 'LP' } }] as any)
    db.artistFollow.findMany.mockResolvedValue([{ createdAt: t3, artist: { id: 'art_1', name: 'Artist' } }] as any)
    db.likedTrack.count.mockResolvedValue(7)

    const res = await service.sidebar(user)
    expect(res.likedTracksCount).toBe(7)
    expect(res.items.map(i => `${i.kind}:${i.item.id as string}`)).toEqual([
      'album:alb_1',
      'artist:art_1',
      'playlist:pl_1',
    ])
  })

  it('likes ready tracks idempotently and rejects non-ready tracks', async () => {
    db.track.findUnique.mockResolvedValueOnce({ id: 'trk_1', status: TrackStatus.pending } as any)
    await expect(service.likeTrack('trk_1', user)).rejects.toThrow(TrackNotFoundError)

    db.track.findUnique.mockResolvedValueOnce({ id: 'trk_1', status: TrackStatus.ready } as any)
    db.likedTrack.create.mockRejectedValue({ code: 'P2002' })

    const res = await service.likeTrack('trk_1', user)
    expect(res).toEqual({ liked: true })
  })

  it('rejects saving unpublished albums', async () => {
    db.album.findUnique.mockResolvedValue({ id: 'alb_1', status: AlbumStatus.draft } as any)
    await expect(service.saveAlbum('alb_1', user)).rejects.toThrow(AlbumNotFoundError)
  })

  it('decrements artist followerCount only when unfollow deletes a row', async () => {
    const tx = mockDeep<DatabaseService>()
    tx.artistFollow.deleteMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 })
    db.$transaction.mockImplementation((cb: any) => cb(tx))

    await service.unfollowArtist('art_1', user)
    expect(tx.artist.update).not.toHaveBeenCalled()

    await service.unfollowArtist('art_1', user)
    expect(tx.artist.update).toHaveBeenCalledWith({
      where: { id: 'art_1' },
      data: { followerCount: { decrement: 1 } },
    })
  })
})
