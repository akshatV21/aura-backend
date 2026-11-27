import { Injectable } from '@nestjs/common'
import { DatabaseService, isUniqueViolation } from '@app/database'
import { CursorPaginationDto, User } from '@app/utils'
import { AlbumStatus, Prisma, Role, TrackStatus } from 'generated/prisma/client'
import {
  AlbumNotFoundError,
  AlbumNotPublishableError,
  ArtistNotFoundError,
  DuplicateAlbumSlugError,
  InvalidReferenceError,
} from '../utils/errors'
import { assertCanMutate, isStaff } from '../utils/permissions'
import { serializeTrackWithLiked } from '../utils/serializers'
import { slugify } from '../utils/slug'
import { CreateAlbumDto } from './dtos/create-album.dto'
import { UpdateAlbumDto } from './dtos/update-album.dto'

@Injectable()
export class AlbumsService {
  constructor(private readonly db: DatabaseService) {}

  async listDrafts(query: CursorPaginationDto, user: User) {
    const limit = query.limit ?? 20

    const where: Prisma.AlbumWhereInput = {
      status: AlbumStatus.draft,
      ...(user.role === Role.admin ? {} : { uploadedById: user.id }),
    }

    const albums = await this.db.album.findMany({
      where,
      cursor: query.cursor ? { id: query.cursor } : undefined,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        title: true,
        slug: true,
        type: true,
        status: true,
        cover: true,
        blurhash: true,
        color: true,
        trackCount: true,
        durationMs: true,
        updatedAt: true,
        artist: { select: { id: true, name: true, slug: true } },
      },
      take: limit + 1,
    })

    let nextCursor: string | null = null
    if (albums.length > limit) {
      const next = albums.pop()!
      nextCursor = next.id
    }

    return { albums, cursor: nextCursor }
  }

  async create(data: CreateAlbumDto, user: User) {
    const artist = await this.db.artist.findUnique({
      where: { id: data.artistId },
      select: { id: true },
    })
    if (!artist) throw new ArtistNotFoundError()

    const genreIds = data.genreIds ? await this.validateGenreIds(data.genreIds) : []
    const slug = slugify(data.slug ?? data.title)

    try {
      const album = await this.db.album.create({
        data: {
          artistId: data.artistId,
          title: data.title,
          slug,
          type: data.type,
          status: AlbumStatus.draft,
          releaseDate: data.releaseDate ? new Date(data.releaseDate) : undefined,
          label: data.label,
          uploadedById: user.id,
          genres: genreIds.length > 0 ? { create: genreIds.map(genreId => ({ genreId })) } : undefined,
        },
        include: {
          artist: { select: { id: true, name: true, slug: true, avatar: true } },
          genres: { include: { genre: true } },
        },
      })

      return {
        ...album,
        genres: album.genres.map(g => g.genre),
      }
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateAlbumSlugError()
      throw err
    }
  }

  async byId(id: string, user: User) {
    const album = await this.db.album.findUnique({
      where: { id },
      include: {
        artist: {
          select: { id: true, name: true, slug: true, avatar: true },
        },
        genres: {
          include: { genre: { select: { id: true, name: true, slug: true } } },
        },
        savedBy: {
          where: { userId: user.id },
          select: { userId: true },
        },
        tracks: {
          orderBy: [{ discNumber: 'asc' }, { trackNumber: 'asc' }],
          include: {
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
        },
      },
    })

    if (!album) throw new AlbumNotFoundError()

    const staff = isStaff(user.role)
    if (album.status !== AlbumStatus.published && !staff) {
      throw new AlbumNotFoundError()
    }

    const visibleTracks = staff ? album.tracks : album.tracks.filter(t => t.status === TrackStatus.ready)
    const { savedBy, genres, tracks: _rawTracks, ...rest } = album

    return {
      ...rest,
      genres: genres.map(g => g.genre),
      isSaved: savedBy.length > 0,
      tracks: visibleTracks.map(t => serializeTrackWithLiked(t)),
    }
  }

  async update(id: string, data: UpdateAlbumDto, user: User) {
    const existing = await this.db.album.findUnique({
      where: { id },
      select: { id: true, uploadedById: true },
    })
    if (!existing) throw new AlbumNotFoundError()

    assertCanMutate(existing.uploadedById, user)

    const genreIds = data.genreIds !== undefined ? await this.validateGenreIds(data.genreIds) : undefined

    const updateData: Prisma.AlbumUpdateInput = {}
    if (data.title !== undefined) updateData.title = data.title
    if (data.slug !== undefined) updateData.slug = slugify(data.slug)
    if (data.type !== undefined) updateData.type = data.type
    if (data.releaseDate !== undefined) updateData.releaseDate = new Date(data.releaseDate)
    if (data.label !== undefined) updateData.label = data.label

    try {
      const updated = await this.db.$transaction(async tx => {
        if (genreIds !== undefined) {
          await tx.albumGenre.deleteMany({ where: { albumId: id } })
          if (genreIds.length > 0) {
            await tx.albumGenre.createMany({
              data: genreIds.map(genreId => ({ albumId: id, genreId })),
            })
          }
        }

        return tx.album.update({
          where: { id },
          data: updateData,
          include: {
            artist: { select: { id: true, name: true, slug: true, avatar: true } },
            genres: { include: { genre: true } },
          },
        })
      })

      return {
        ...updated,
        genres: updated.genres.map(g => g.genre),
      }
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateAlbumSlugError()
      throw err
    }
  }

  async delete(id: string, user: User) {
    const existing = await this.db.album.findUnique({
      where: { id },
      select: { id: true, uploadedById: true },
    })
    if (!existing) throw new AlbumNotFoundError()

    assertCanMutate(existing.uploadedById, user)

    await this.db.album.delete({ where: { id } })
  }

  async publish(id: string, user: User) {
    const album = await this.db.album.findUnique({
      where: { id },
      select: {
        id: true,
        uploadedById: true,
        publishedAt: true,
        tracks: {
          select: { id: true, status: true, durationMs: true },
        },
      },
    })
    if (!album) throw new AlbumNotFoundError()

    assertCanMutate(album.uploadedById, user)

    if (album.tracks.length === 0) {
      throw new AlbumNotPublishableError('Cannot publish an album with no tracks.')
    }

    if (album.tracks.some(t => t.status !== TrackStatus.ready)) {
      throw new AlbumNotPublishableError('All tracks must finish processing before publishing.')
    }

    const trackCount = album.tracks.length
    const durationMs = album.tracks.reduce((sum, t) => sum + (t.durationMs ?? 0), 0)

    return this.db.album.update({
      where: { id },
      data: {
        status: AlbumStatus.published,
        publishedAt: album.publishedAt ?? new Date(),
        trackCount,
        durationMs,
      },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        publishedAt: true,
        trackCount: true,
        durationMs: true,
      },
    })
  }

  async unpublish(id: string, user: User) {
    const album = await this.db.album.findUnique({
      where: { id },
      select: { id: true, uploadedById: true },
    })
    if (!album) throw new AlbumNotFoundError()

    assertCanMutate(album.uploadedById, user)

    return this.db.album.update({
      where: { id },
      data: { status: AlbumStatus.draft },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
      },
    })
  }

  private async validateGenreIds(genreIds: string[]): Promise<string[]> {
    const unique = Array.from(new Set(genreIds))
    if (unique.length === 0) return []

    const found = await this.db.genre.findMany({
      where: { id: { in: unique } },
      select: { id: true },
    })

    if (found.length !== unique.length) {
      throw new InvalidReferenceError('One or more genre IDs do not exist.')
    }

    return unique
  }
}
