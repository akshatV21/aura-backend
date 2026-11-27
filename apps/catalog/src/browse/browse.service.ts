import { Injectable } from '@nestjs/common'
import { DatabaseService } from '@app/database'
import { CursorPaginationDto } from '@app/utils'
import { AlbumStatus } from 'generated/prisma/enums'
import { GenreNotFoundError } from '../utils/errors'
import { NewReleasesQueryDto } from './dtos/new-releases.dto'

@Injectable()
export class BrowseService {
  constructor(private readonly db: DatabaseService) {}

  async newReleases(query: NewReleasesQueryDto) {
    const limit = query.limit ?? 20

    const albums = await this.db.album.findMany({
      where: {
        status: AlbumStatus.published,
        ...(query.type ? { type: query.type } : {}),
      },
      cursor: query.cursor ? { id: query.cursor } : undefined,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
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
        trackCount: true,
        durationMs: true,
        artist: {
          select: { id: true, name: true, slug: true, avatar: true },
        },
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

  async byGenre(slug: string, query: CursorPaginationDto) {
    const genre = await this.db.genre.findUnique({
      where: { slug: slug.trim().toLowerCase() },
      select: { id: true, name: true, slug: true },
    })
    if (!genre) throw new GenreNotFoundError()

    const limit = query.limit ?? 20

    const albums = await this.db.album.findMany({
      where: {
        status: AlbumStatus.published,
        genres: { some: { genreId: genre.id } },
      },
      cursor: query.cursor ? { id: query.cursor } : undefined,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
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
        trackCount: true,
        durationMs: true,
        artist: {
          select: { id: true, name: true, slug: true, avatar: true },
        },
      },
      take: limit + 1,
    })

    let nextCursor: string | null = null
    if (albums.length > limit) {
      const next = albums.pop()!
      nextCursor = next.id
    }

    return { genre, albums, cursor: nextCursor }
  }
}
