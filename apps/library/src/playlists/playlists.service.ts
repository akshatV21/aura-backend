import { Injectable } from '@nestjs/common'
import { DatabaseService, isUniqueViolation } from '@app/database'
import { User } from '@app/utils'
import { Prisma, Role, TrackStatus, Visibility } from 'generated/prisma/client'
import {
  CannotAddOwnerAsCollaboratorError,
  CannotFollowOwnPlaylistError,
  ForbiddenPlaylistActionError,
  InvalidReorderError,
  PlaylistNotFoundError,
  PlaylistTrackNotFoundError,
  TrackNotFoundError,
  UserNotFoundError,
} from '../utils/errors'
import { generateKeyBetween, generateNKeysBetween } from '../utils/fractional-index'
import { serializeTrack } from '../utils/serializers'
import { AddPlaylistTracksDto } from './dtos/add-tracks.dto'
import { CreatePlaylistDto } from './dtos/create-playlist.dto'
import { ReorderTrackDto } from './dtos/reorder-track.dto'
import { UpdatePlaylistDto } from './dtos/update-playlist.dto'

@Injectable()
export class PlaylistsService {
  constructor(private readonly db: DatabaseService) {}

  async create(data: CreatePlaylistDto, user: User) {
    return this.db.playlist.create({
      data: {
        ownerId: user.id,
        name: data.name,
        description: data.description,
        visibility: data.visibility ?? Visibility.public,
        collaborative: data.collaborative ?? false,
      },
      select: {
        id: true,
        ownerId: true,
        name: true,
        description: true,
        cover: true,
        blurhash: true,
        color: true,
        visibility: true,
        collaborative: true,
        trackCount: true,
        durationMs: true,
        followerCount: true,
        createdAt: true,
        updatedAt: true,
      },
    })
  }

  async byId(id: string, user: User) {
    const playlist = await this.db.playlist.findUnique({
      where: { id },
      include: {
        owner: {
          select: { id: true, username: true, displayName: true, avatar: true },
        },
        collaborators: {
          include: {
            user: { select: { id: true, username: true, displayName: true, avatar: true } },
          },
        },
        followers: {
          where: { userId: user.id },
          select: { userId: true },
        },
        tracks: {
          orderBy: { position: 'asc' },
          include: {
            addedBy: {
              select: { id: true, username: true, displayName: true, avatar: true },
            },
            track: {
              include: {
                album: {
                  select: { id: true, title: true, slug: true, cover: true, blurhash: true, color: true },
                },
                artists: {
                  orderBy: { order: 'asc' },
                  include: {
                    artist: { select: { id: true, name: true, slug: true, avatar: true } },
                  },
                },
              },
            },
          },
        },
      },
    })

    if (!playlist) throw new PlaylistNotFoundError()

    const isOwner = playlist.ownerId === user.id
    const isAdmin = user.role === Role.admin
    const isCollaborator = playlist.collaborators.some(c => c.userId === user.id)

    if (playlist.visibility === Visibility.private && !isOwner && !isAdmin && !isCollaborator) {
      throw new PlaylistNotFoundError()
    }

    const canEditTracks = isOwner || isAdmin || (playlist.collaborative && isCollaborator)
    const { followers, collaborators, tracks, ...rest } = playlist

    return {
      ...rest,
      collaborators: collaborators.map(c => c.user),
      tracks: tracks.map(entry => ({
        id: entry.id,
        position: entry.position,
        addedAt: entry.addedAt,
        addedBy: entry.addedBy,
        track: serializeTrack(entry.track),
      })),
      isFollowing: followers.length > 0,
      isOwner,
      canEditTracks,
    }
  }

  async update(id: string, data: UpdatePlaylistDto, user: User) {
    const existing = await this.db.playlist.findUnique({
      where: { id },
      select: { id: true, ownerId: true },
    })
    if (!existing) throw new PlaylistNotFoundError()
    if (existing.ownerId !== user.id && user.role !== Role.admin) throw new ForbiddenPlaylistActionError()

    const updateData: Prisma.PlaylistUpdateInput = {}
    if (data.name !== undefined) updateData.name = data.name
    if (data.description !== undefined) updateData.description = data.description
    if (data.visibility !== undefined) updateData.visibility = data.visibility
    if (data.collaborative !== undefined) updateData.collaborative = data.collaborative

    return this.db.playlist.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        ownerId: true,
        name: true,
        description: true,
        cover: true,
        blurhash: true,
        color: true,
        visibility: true,
        collaborative: true,
        trackCount: true,
        durationMs: true,
        followerCount: true,
        updatedAt: true,
      },
    })
  }

  async delete(id: string, user: User) {
    const existing = await this.db.playlist.findUnique({
      where: { id },
      select: { id: true, ownerId: true },
    })
    if (!existing) throw new PlaylistNotFoundError()
    if (existing.ownerId !== user.id && user.role !== Role.admin) throw new ForbiddenPlaylistActionError()

    await this.db.playlist.delete({ where: { id } })
  }

  async addTracks(playlistId: string, data: AddPlaylistTracksDto, user: User) {
    await this.assertCanEditTracks(playlistId, user)

    const uniqueIds = Array.from(new Set(data.trackIds))
    const foundTracks = await this.db.track.findMany({
      where: { id: { in: uniqueIds }, status: TrackStatus.ready },
      select: { id: true, durationMs: true },
    })

    if (foundTracks.length !== uniqueIds.length) {
      throw new TrackNotFoundError()
    }

    const durationById = new Map(foundTracks.map(t => [t.id, t.durationMs ?? 0]))
    const addedDuration = data.trackIds.reduce((sum, id) => sum + (durationById.get(id) ?? 0), 0)

    return this.db.$transaction(async tx => {
      const last = await tx.playlistTrack.findFirst({
        where: { playlistId },
        orderBy: { position: 'desc' },
        select: { position: true },
      })

      const positions = generateNKeysBetween(last?.position ?? null, null, data.trackIds.length)

      const entries = await Promise.all(
        data.trackIds.map((trackId, index) =>
          tx.playlistTrack.create({
            data: {
              playlistId,
              trackId,
              addedById: user.id,
              position: positions[index],
            },
            select: {
              id: true,
              trackId: true,
              position: true,
              addedAt: true,
            },
          }),
        ),
      )

      const updated = await tx.playlist.update({
        where: { id: playlistId },
        data: {
          trackCount: { increment: data.trackIds.length },
          durationMs: { increment: addedDuration },
        },
        select: { trackCount: true, durationMs: true },
      })

      return {
        entries,
        trackCount: updated.trackCount,
        durationMs: updated.durationMs,
      }
    })
  }

  async removeTrack(playlistId: string, entryId: string, user: User) {
    await this.assertCanEditTracks(playlistId, user)

    return this.db.$transaction(async tx => {
      const entry = await tx.playlistTrack.findUnique({
        where: { id: entryId },
        select: { id: true, playlistId: true },
      })

      if (!entry || entry.playlistId !== playlistId) {
        throw new PlaylistTrackNotFoundError()
      }

      await tx.playlistTrack.delete({ where: { id: entryId } })

      const remaining = await tx.playlistTrack.findMany({
        where: { playlistId },
        select: { track: { select: { durationMs: true } } },
      })

      const trackCount = remaining.length
      const durationMs = remaining.reduce((sum, r) => sum + (r.track.durationMs ?? 0), 0)

      await tx.playlist.update({
        where: { id: playlistId },
        data: { trackCount, durationMs },
      })

      return { trackCount, durationMs }
    })
  }

  async reorderTrack(playlistId: string, entryId: string, data: ReorderTrackDto, user: User) {
    await this.assertCanEditTracks(playlistId, user)

    if (!data.beforeId && !data.afterId) {
      throw new InvalidReorderError('Provide at least one of beforeId or afterId.')
    }
    if (data.beforeId === entryId || data.afterId === entryId) {
      throw new InvalidReorderError('A playlist entry cannot be positioned relative to itself.')
    }
    if (data.beforeId && data.beforeId === data.afterId) {
      throw new InvalidReorderError('beforeId and afterId must be distinct entries.')
    }

    const entry = await this.db.playlistTrack.findUnique({
      where: { id: entryId },
      select: { id: true, playlistId: true },
    })
    if (!entry || entry.playlistId !== playlistId) {
      throw new PlaylistTrackNotFoundError()
    }

    const [before, after] = await Promise.all([
      data.beforeId
        ? this.db.playlistTrack.findUnique({
            where: { id: data.beforeId },
            select: { id: true, playlistId: true, position: true },
          })
        : Promise.resolve(null),
      data.afterId
        ? this.db.playlistTrack.findUnique({
            where: { id: data.afterId },
            select: { id: true, playlistId: true, position: true },
          })
        : Promise.resolve(null),
    ])

    if (data.beforeId && (!before || before.playlistId !== playlistId)) {
      throw new PlaylistTrackNotFoundError()
    }
    if (data.afterId && (!after || after.playlistId !== playlistId)) {
      throw new PlaylistTrackNotFoundError()
    }
    if (before && after && before.position >= after.position) {
      throw new InvalidReorderError('beforeId must appear before afterId in the playlist.')
    }

    const position = generateKeyBetween(before?.position ?? null, after?.position ?? null)

    return this.db.playlistTrack.update({
      where: { id: entryId },
      data: { position },
      select: { id: true, position: true },
    })
  }

  async addCollaborator(playlistId: string, targetUserId: string, user: User) {
    const playlist = await this.db.playlist.findUnique({
      where: { id: playlistId },
      select: { id: true, ownerId: true },
    })
    if (!playlist) throw new PlaylistNotFoundError()
    if (playlist.ownerId !== user.id && user.role !== Role.admin) throw new ForbiddenPlaylistActionError()

    if (targetUserId === playlist.ownerId) {
      throw new CannotAddOwnerAsCollaboratorError()
    }

    const target = await this.db.user.findUnique({
      where: { id: targetUserId },
      select: { id: true },
    })
    if (!target) throw new UserNotFoundError()

    try {
      await this.db.$transaction([
        this.db.playlistCollaborator.create({
          data: { playlistId, userId: targetUserId },
        }),
        this.db.playlist.update({
          where: { id: playlistId },
          data: { collaborative: true },
        }),
      ])
    } catch (err) {
      if (isUniqueViolation(err)) {
        await this.db.playlist.update({ where: { id: playlistId }, data: { collaborative: true } })
        return { added: true }
      }
      throw err
    }

    return { added: true }
  }

  async removeCollaborator(playlistId: string, targetUserId: string, user: User) {
    const playlist = await this.db.playlist.findUnique({
      where: { id: playlistId },
      select: { id: true, ownerId: true },
    })
    if (!playlist) throw new PlaylistNotFoundError()
    if (playlist.ownerId !== user.id && user.role !== Role.admin) throw new ForbiddenPlaylistActionError()

    await this.db.playlistCollaborator.deleteMany({
      where: { playlistId, userId: targetUserId },
    })

    return { removed: true }
  }

  async follow(playlistId: string, user: User) {
    const playlist = await this.db.playlist.findUnique({
      where: { id: playlistId },
      select: {
        id: true,
        ownerId: true,
        visibility: true,
        collaborators: { where: { userId: user.id }, select: { userId: true } },
      },
    })
    if (!playlist) throw new PlaylistNotFoundError()
    if (playlist.ownerId === user.id) throw new CannotFollowOwnPlaylistError()

    if (playlist.visibility === Visibility.private && user.role !== Role.admin && playlist.collaborators.length === 0) {
      throw new PlaylistNotFoundError()
    }

    try {
      await this.db.$transaction([
        this.db.playlistFollow.create({
          data: { userId: user.id, playlistId },
        }),
        this.db.playlist.update({
          where: { id: playlistId },
          data: { followerCount: { increment: 1 } },
        }),
      ])
    } catch (err) {
      if (isUniqueViolation(err)) return { following: true }
      throw err
    }

    return { following: true }
  }

  async unfollow(playlistId: string, user: User) {
    await this.db.$transaction(async tx => {
      const deleted = await tx.playlistFollow.deleteMany({
        where: { userId: user.id, playlistId },
      })

      if (deleted.count > 0) {
        await tx.playlist.update({
          where: { id: playlistId },
          data: { followerCount: { decrement: 1 } },
        })
      }
    })

    return { following: false }
  }

  private async assertCanEditTracks(playlistId: string, user: User) {
    const playlist = await this.db.playlist.findUnique({
      where: { id: playlistId },
      select: {
        id: true,
        ownerId: true,
        collaborative: true,
        collaborators: { where: { userId: user.id }, select: { userId: true } },
      },
    })

    if (!playlist) throw new PlaylistNotFoundError()

    const isOwner = playlist.ownerId === user.id
    const isAdmin = user.role === Role.admin
    const isCollaborator = playlist.collaborators.length > 0

    if (!isOwner && !isAdmin && !(playlist.collaborative && isCollaborator)) {
      throw new ForbiddenPlaylistActionError()
    }

    return playlist
  }
}
