import { DatabaseService } from '@app/database'
import { Role, TrackStatus, Visibility } from 'generated/prisma/enums'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import {
  CannotAddOwnerAsCollaboratorError,
  CannotFollowOwnPlaylistError,
  ForbiddenPlaylistActionError,
  InvalidReorderError,
  PlaylistNotFoundError,
} from '../utils/errors'
import { PlaylistsService } from './playlists.service'

describe('PlaylistsService', () => {
  let db: DeepMockProxy<DatabaseService>
  let service: PlaylistsService

  const owner = { id: 'user_owner', role: Role.user }
  const collab = { id: 'user_collab', role: Role.user }
  const stranger = { id: 'user_stranger', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    service = new PlaylistsService(db)
  })

  it('hides private playlists from non-collaborators and exposes them to collaborators', async () => {
    db.playlist.findUnique.mockResolvedValue({
      id: 'pl_1',
      ownerId: 'user_owner',
      visibility: Visibility.private,
      collaborative: true,
      collaborators: [{ userId: 'user_collab', user: { id: 'user_collab', username: 'c', displayName: 'C' } }],
      followers: [],
      tracks: [
        {
          id: 'pt_1',
          position: 'i',
          addedAt: new Date(),
          addedBy: null,
          track: { id: 'trk_1', playCount: BigInt(12), album: {}, artists: [] },
        },
      ],
    } as any)

    await expect(service.byId('pl_1', stranger)).rejects.toThrow(PlaylistNotFoundError)

    const view = await service.byId('pl_1', collab)
    expect(view.canEditTracks).toBe(true)
    expect(view.tracks[0].track.playCount).toBe(12)
  })

  it('appends duplicate-capable tracks using fractional keys and updates playlist totals', async () => {
    db.playlist.findUnique.mockResolvedValue({
      id: 'pl_1',
      ownerId: 'user_owner',
      collaborative: false,
      collaborators: [],
    } as any)
    db.track.findMany.mockResolvedValue([{ id: 'trk_1', durationMs: 120_000 }] as any)

    const tx = mockDeep<DatabaseService>()
    tx.playlistTrack.findFirst.mockResolvedValue({ position: 'i' } as any)
    tx.playlistTrack.create
      .mockResolvedValueOnce({ id: 'pt_2', trackId: 'trk_1', position: 'r', addedAt: new Date() } as any)
      .mockResolvedValueOnce({ id: 'pt_3', trackId: 'trk_1', position: 'w', addedAt: new Date() } as any)
    tx.playlist.update.mockResolvedValue({ trackCount: 3, durationMs: 360_000 } as any)
    db.$transaction.mockImplementation((cb: any) => cb(tx))

    const res = await service.addTracks('pl_1', { trackIds: ['trk_1', 'trk_1'] }, owner)
    expect(res.entries).toHaveLength(2)
    expect(tx.playlist.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { trackCount: { increment: 2 }, durationMs: { increment: 240_000 } },
      }),
    )
    expect(TrackStatus.ready).toBe('ready')
  })

  it('reorders a track in a single-row update and validates bounds', async () => {
    db.playlist.findUnique.mockResolvedValue({
      id: 'pl_1',
      ownerId: 'user_owner',
      collaborative: false,
      collaborators: [],
    } as any)

    await expect(service.reorderTrack('pl_1', 'pt_2', {}, owner)).rejects.toThrow(InvalidReorderError)

    db.playlistTrack.findUnique
      .mockResolvedValueOnce({ id: 'pt_2', playlistId: 'pl_1' } as any)
      .mockResolvedValueOnce({ id: 'pt_1', playlistId: 'pl_1', position: 'i' } as any)
      .mockResolvedValueOnce({ id: 'pt_3', playlistId: 'pl_1', position: 'r' } as any)
    db.playlistTrack.update.mockResolvedValue({ id: 'pt_2', position: 'm' } as any)

    const moved = await service.reorderTrack('pl_1', 'pt_2', { beforeId: 'pt_1', afterId: 'pt_3' }, owner)
    expect(moved.id).toBe('pt_2')
    expect('i' < moved.position && moved.position < 'r').toBe(true)
    expect(db.playlistTrack.update).toHaveBeenCalledTimes(1)
  })

  it('enforces collaborator management rules and prevents following own playlist', async () => {
    db.playlist.findUnique.mockResolvedValue({
      id: 'pl_1',
      ownerId: 'user_owner',
      visibility: Visibility.public,
      collaborators: [],
    } as any)

    await expect(service.addCollaborator('pl_1', 'user_collab', stranger)).rejects.toThrow(ForbiddenPlaylistActionError)
    await expect(service.addCollaborator('pl_1', 'user_owner', owner)).rejects.toThrow(
      CannotAddOwnerAsCollaboratorError,
    )
    await expect(service.follow('pl_1', owner)).rejects.toThrow(CannotFollowOwnPlaylistError)
  })
})
