import { Injectable, Logger } from '@nestjs/common'
import { DatabaseService, isUniqueViolation } from '@app/database'
import { BUCKETS, StorageService } from '@app/storage'
import { User, safeEmit } from '@app/utils'
import { AlbumStatus, ArtistRole, Prisma, TrackStatus } from 'generated/prisma/client'
import {
  AlbumNotFoundError,
  DuplicateTrackPositionError,
  InvalidReferenceError,
  TrackNotFoundError,
} from '../utils/errors'
import { assertCanMutate, isStaff } from '../utils/permissions'
import { serializeTrack, serializeTrackWithLiked } from '../utils/serializers'
import { CreateTrackDto } from './dtos/create-track.dto'
import { TrackArtistInputDto } from './dtos/track-artist-input.dto'
import { UpdateTrackDto } from './dtos/update-track.dto'

@Injectable()
export class TracksService {
  private readonly logger = new Logger(TracksService.name)

  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
  ) {}

  async create(albumId: string, data: CreateTrackDto, user: User) {
    const album = await this.db.album.findUnique({
      where: { id: albumId },
      select: { id: true, artistId: true, uploadedById: true },
    })
    if (!album) throw new AlbumNotFoundError()

    assertCanMutate(album.uploadedById, user)

    const resolvedArtists = data.artists
      ? await this.validateAndResolveArtists(data.artists)
      : [{ artistId: album.artistId, role: ArtistRole.primary, order: 0 }]

    try {
      const track = await this.db.track.create({
        data: {
          albumId: album.id,
          title: data.title,
          discNumber: data.discNumber ?? 1,
          trackNumber: data.trackNumber,
          explicit: data.explicit ?? false,
          status: TrackStatus.pending,
          uploadedById: user.id,
          artists: {
            create: resolvedArtists,
          },
        },
        include: {
          artists: {
            orderBy: { order: 'asc' },
            include: {
              artist: { select: { id: true, name: true, slug: true, avatar: true } },
            },
          },
        },
      })

      return serializeTrack(track)
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateTrackPositionError()
      throw err
    }
  }

  async byId(id: string, user: User) {
    const track = await this.db.track.findUnique({
      where: { id },
      include: {
        album: {
          select: {
            id: true,
            title: true,
            slug: true,
            cover: true,
            blurhash: true,
            color: true,
            status: true,
            artistId: true,
            uploadedById: true,
          },
        },
        artists: {
          orderBy: { order: 'asc' },
          include: {
            artist: { select: { id: true, name: true, slug: true, avatar: true } },
          },
        },
        likedBy: {
          where: { userId: user.id },
          select: { userId: true },
        },
      },
    })

    if (!track) throw new TrackNotFoundError()

    if (!isStaff(user.role) && (track.status !== TrackStatus.ready || track.album.status !== AlbumStatus.published)) {
      throw new TrackNotFoundError()
    }

    return serializeTrackWithLiked(track)
  }

  async update(id: string, data: UpdateTrackDto, user: User) {
    const existing = await this.db.track.findUnique({
      where: { id },
      select: {
        id: true,
        uploadedById: true,
        album: { select: { uploadedById: true } },
      },
    })
    if (!existing) throw new TrackNotFoundError()

    assertCanMutate(existing.uploadedById ?? existing.album.uploadedById, user)

    const resolvedArtists = data.artists ? await this.validateAndResolveArtists(data.artists) : undefined

    const updateData: Prisma.TrackUpdateInput = {}
    if (data.title !== undefined) updateData.title = data.title
    if (data.discNumber !== undefined) updateData.discNumber = data.discNumber
    if (data.trackNumber !== undefined) updateData.trackNumber = data.trackNumber
    if (data.explicit !== undefined) updateData.explicit = data.explicit

    try {
      const updated = await this.db.$transaction(async tx => {
        if (resolvedArtists) {
          await tx.trackArtist.deleteMany({ where: { trackId: id } })
          await tx.trackArtist.createMany({
            data: resolvedArtists.map(a => ({ trackId: id, ...a })),
          })
        }

        return tx.track.update({
          where: { id },
          data: updateData,
          include: {
            artists: {
              orderBy: { order: 'asc' },
              include: {
                artist: { select: { id: true, name: true, slug: true, avatar: true } },
              },
            },
          },
        })
      })

      return serializeTrack(updated)
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateTrackPositionError()
      throw err
    }
  }

  async delete(id: string, user: User) {
    const existing = await this.db.track.findUnique({
      where: { id },
      select: {
        id: true,
        albumId: true,
        status: true,
        sourcePath: true,
        peaksPath: true,
        uploadedById: true,
        album: { select: { uploadedById: true } },
      },
    })
    if (!existing) throw new TrackNotFoundError()

    assertCanMutate(existing.uploadedById ?? existing.album.uploadedById, user)

    await this.db.$transaction(async tx => {
      await tx.track.delete({ where: { id } })

      if (existing.status === TrackStatus.ready) {
        const stats = await tx.track.aggregate({
          where: { albumId: existing.albumId, status: TrackStatus.ready },
          _count: { id: true },
          _sum: { durationMs: true },
        })

        await tx.album.update({
          where: { id: existing.albumId },
          data: {
            trackCount: stats._count.id,
            durationMs: stats._sum.durationMs ?? 0,
          },
        })
      }
    })

    if (existing.sourcePath) {
      safeEmit(this.storage.delete(BUCKETS.UPLOADS, existing.sourcePath), this.logger, `cleanup upload ${id}`)
    }
    if (existing.peaksPath) {
      safeEmit(this.storage.delete(BUCKETS.AUDIO, existing.peaksPath), this.logger, `cleanup peaks ${id}`)
    }
  }

  private async validateAndResolveArtists(inputs: TrackArtistInputDto[]) {
    if (inputs.length === 0) {
      throw new InvalidReferenceError('At least one primary artist is required.')
    }

    const deduped = new Map<string, { artistId: string; role: ArtistRole; order: number }>()
    for (const [index, item] of inputs.entries()) {
      if (!deduped.has(item.artistId)) {
        deduped.set(item.artistId, {
          artistId: item.artistId,
          role: item.role,
          order: item.order ?? index,
        })
      }
    }

    const resolved = Array.from(deduped.values())
    if (!resolved.some(a => a.role === ArtistRole.primary)) {
      throw new InvalidReferenceError('At least one primary artist is required.')
    }

    const ids = resolved.map(a => a.artistId)
    const found = await this.db.artist.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    })

    if (found.length !== ids.length) {
      throw new InvalidReferenceError('One or more artist IDs do not exist.')
    }

    return resolved
  }
}
