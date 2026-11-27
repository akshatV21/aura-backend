import { Injectable } from '@nestjs/common'
import { DatabaseService, isUniqueViolation } from '@app/database'
import { User } from '@app/utils'
import { AlbumStatus, Prisma, Role, TrackStatus } from 'generated/prisma/client'
import { ArtistNotFoundError, DuplicateArtistSlugError } from '../utils/errors'
import { assertCanMutate, isStaff } from '../utils/permissions'
import { serializeTrackWithLiked } from '../utils/serializers'
import { slugify } from '../utils/slug'
import { ArtistAlbumsQueryDto } from './dtos/artist-albums.dto'
import { CreateArtistDto } from './dtos/create-artist.dto'
import { ListArtistsQueryDto } from './dtos/list-artists.dto'
import { UpdateArtistDto } from './dtos/update-artist.dto'

@Injectable()
export class ArtistsService {
  constructor(private readonly db: DatabaseService) {}

  async list(query: ListArtistsQueryDto) {
    const limit = query.limit ?? 20
    const q = query.q?.trim()

    const where: Prisma.ArtistWhereInput = q ? { name: { contains: q, mode: 'insensitive' } } : {}

    const artists = await this.db.artist.findMany({
      where,
      cursor: query.cursor ? { id: query.cursor } : undefined,
      orderBy: [{ followerCount: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        slug: true,
        avatar: true,
        blurhash: true,
        color: true,
        followerCount: true,
        monthlyListeners: true,
      },
      take: limit + 1,
    })

    let nextCursor: string | null = null
    if (artists.length > limit) {
      const next = artists.pop()!
      nextCursor = next.id
    }

    return { artists, cursor: nextCursor }
  }

  async create(data: CreateArtistDto, user: User) {
    const slug = slugify(data.slug ?? data.name)

    try {
      return await this.db.artist.create({
        data: {
          name: data.name,
          slug,
          bio: data.bio,
          uploadedById: user.id,
        },
        select: {
          id: true,
          name: true,
          slug: true,
          bio: true,
          avatar: true,
          banner: true,
          followerCount: true,
          monthlyListeners: true,
          createdAt: true,
        },
      })
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateArtistSlugError()
      throw err
    }
  }

  async bySlug(slug: string, user: User) {
    const artist = await this.db.artist.findUnique({
      where: { slug: slug.trim().toLowerCase() },
      select: {
        id: true,
        name: true,
        slug: true,
        bio: true,
        avatar: true,
        banner: true,
        blurhash: true,
        color: true,
        followerCount: true,
        monthlyListeners: true,
        createdAt: true,
        followers: {
          where: { userId: user.id },
          select: { userId: true },
        },
        albums: {
          where: { status: AlbumStatus.published },
          orderBy: [{ releaseDate: 'desc' }, { publishedAt: 'desc' }],
          take: 6,
          select: {
            id: true,
            title: true,
            slug: true,
            type: true,
            cover: true,
            blurhash: true,
            color: true,
            releaseDate: true,
            publishedAt: true,
          },
        },
      },
    })

    if (!artist) throw new ArtistNotFoundError()

    const { followers, ...rest } = artist
    return {
      ...rest,
      isFollowing: followers.length > 0,
    }
  }

  async topTracks(artistId: string, user: User) {
    const exists = await this.db.artist.findUnique({ where: { id: artistId }, select: { id: true } })
    if (!exists) throw new ArtistNotFoundError()

    const tracks = await this.db.track.findMany({
      where: {
        status: TrackStatus.ready,
        album: { status: AlbumStatus.published },
        artists: { some: { artistId } },
      },
      orderBy: [{ playCount: 'desc' }, { createdAt: 'asc' }],
      take: 10,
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
        likedBy: {
          where: { userId: user.id },
          select: { userId: true },
        },
      },
    })

    return tracks.map(t => serializeTrackWithLiked(t))
  }

  async albums(artistId: string, query: ArtistAlbumsQueryDto, user: User) {
    const exists = await this.db.artist.findUnique({ where: { id: artistId }, select: { id: true } })
    if (!exists) throw new ArtistNotFoundError()

    const limit = query.limit ?? 20
    const showDrafts = Boolean(query.includeDrafts && isStaff(user.role))

    const statusFilter: Prisma.AlbumWhereInput = showDrafts
      ? user.role === Role.admin
        ? {}
        : { OR: [{ status: AlbumStatus.published }, { status: AlbumStatus.draft, uploadedById: user.id }] }
      : { status: AlbumStatus.published }

    const where: Prisma.AlbumWhereInput = {
      artistId,
      ...(query.type ? { type: query.type } : {}),
      ...statusFilter,
    }

    const albums = await this.db.album.findMany({
      where,
      cursor: query.cursor ? { id: query.cursor } : undefined,
      orderBy: [{ releaseDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        title: true,
        slug: true,
        type: true,
        status: true,
        cover: true,
        blurhash: true,
        color: true,
        releaseDate: true,
        publishedAt: true,
        trackCount: true,
        durationMs: true,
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

  async update(id: string, data: UpdateArtistDto, user: User) {
    const existing = await this.db.artist.findUnique({
      where: { id },
      select: { id: true, uploadedById: true },
    })
    if (!existing) throw new ArtistNotFoundError()

    assertCanMutate(existing.uploadedById, user)

    const updateData: Prisma.ArtistUpdateInput = {}
    if (data.name !== undefined) updateData.name = data.name
    if (data.bio !== undefined) updateData.bio = data.bio
    if (data.slug !== undefined) updateData.slug = slugify(data.slug)

    try {
      return await this.db.artist.update({
        where: { id },
        data: updateData,
        select: {
          id: true,
          name: true,
          slug: true,
          bio: true,
          avatar: true,
          banner: true,
          followerCount: true,
          monthlyListeners: true,
          updatedAt: true,
        },
      })
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateArtistSlugError()
      throw err
    }
  }

  async delete(id: string, user: User) {
    const existing = await this.db.artist.findUnique({
      where: { id },
      select: { id: true, uploadedById: true },
    })
    if (!existing) throw new ArtistNotFoundError()

    assertCanMutate(existing.uploadedById, user)

    await this.db.artist.delete({ where: { id } })
  }
}
