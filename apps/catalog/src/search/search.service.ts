import { Injectable } from '@nestjs/common'
import { DatabaseService } from '@app/database'
import { User } from '@app/utils'
import { Prisma } from 'generated/prisma/client'
import { serializeTrackWithLiked } from '../utils/serializers'
import { SearchQueryDto } from './dtos/search-query.dto'
import { buildPrefixTsQuery, escapeLikePattern } from './search-query'

@Injectable()
export class SearchService {
  constructor(private readonly db: DatabaseService) {}

  async search(query: SearchQueryDto, user: User) {
    const type = query.type ?? 'all'
    const q = query.q
    const tsQuery = buildPrefixTsQuery(q)
    const likePattern = escapeLikePattern(q)

    if (type === 'all') {
      const limit = query.limit ?? 5
      const [tracks, artists, albums, playlists] = await Promise.all([
        this.searchTracks(q, tsQuery, likePattern, limit, 0, user.id),
        this.searchArtists(q, tsQuery, likePattern, limit, 0),
        this.searchAlbums(q, tsQuery, likePattern, limit, 0),
        this.searchPlaylists(q, tsQuery, likePattern, limit, 0),
      ])

      return { tracks, artists, albums, playlists }
    }

    const limit = query.limit ?? 20
    const offset = query.offset ?? 0
    const fetchLimit = limit + 1

    switch (type) {
      case 'tracks': {
        const rows = await this.searchTracks(q, tsQuery, likePattern, fetchLimit, offset, user.id)
        const hasMore = rows.length > limit
        return { tracks: hasMore ? rows.slice(0, limit) : rows, nextOffset: hasMore ? offset + limit : null }
      }
      case 'artists': {
        const rows = await this.searchArtists(q, tsQuery, likePattern, fetchLimit, offset)
        const hasMore = rows.length > limit
        return { artists: hasMore ? rows.slice(0, limit) : rows, nextOffset: hasMore ? offset + limit : null }
      }
      case 'albums': {
        const rows = await this.searchAlbums(q, tsQuery, likePattern, fetchLimit, offset)
        const hasMore = rows.length > limit
        return { albums: hasMore ? rows.slice(0, limit) : rows, nextOffset: hasMore ? offset + limit : null }
      }
      case 'playlists': {
        const rows = await this.searchPlaylists(q, tsQuery, likePattern, fetchLimit, offset)
        const hasMore = rows.length > limit
        return { playlists: hasMore ? rows.slice(0, limit) : rows, nextOffset: hasMore ? offset + limit : null }
      }
    }
  }

  private async searchTracks(
    q: string,
    tsQuery: string | null,
    likePattern: string,
    limit: number,
    offset: number,
    userId: string,
  ) {
    const idRows = tsQuery
      ? await this.db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT t."id"
          FROM "Track" t
          INNER JOIN "Album" al ON al."id" = t."albumId"
          WHERE t."status" = 'ready'
            AND al."status" = 'published'
            AND (
              t."searchVector" @@ to_tsquery('simple', ${tsQuery})
              OR similarity(t."title", ${q}) > 0.25
              OR t."title" ILIKE ${likePattern} ESCAPE '\'
            )
          ORDER BY (
            COALESCE(ts_rank_cd(t."searchVector", to_tsquery('simple', ${tsQuery})), 0) * 2.0
            + similarity(t."title", ${q}) * 1.5
            + LN(1 + GREATEST(t."playCount"::double precision, 0)) * 0.25
          ) DESC, t."createdAt" DESC
          LIMIT ${limit} OFFSET ${offset}
        `)
      : await this.db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT t."id"
          FROM "Track" t
          INNER JOIN "Album" al ON al."id" = t."albumId"
          WHERE t."status" = 'ready'
            AND al."status" = 'published'
            AND (similarity(t."title", ${q}) > 0.25 OR t."title" ILIKE ${likePattern} ESCAPE '\')
          ORDER BY (similarity(t."title", ${q}) * 1.5 + LN(1 + GREATEST(t."playCount"::double precision, 0)) * 0.25) DESC
          LIMIT ${limit} OFFSET ${offset}
        `)

    if (idRows.length === 0) return []

    const ids = idRows.map(r => r.id)
    const tracks = await this.db.track.findMany({
      where: { id: { in: ids } },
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
          where: { userId },
          select: { userId: true },
        },
      },
    })

    const byId = new Map(tracks.map(t => [t.id, serializeTrackWithLiked(t)]))
    return ids.flatMap(id => {
      const item = byId.get(id)
      return item ? [item] : []
    })
  }

  private async searchArtists(q: string, tsQuery: string | null, likePattern: string, limit: number, offset: number) {
    const idRows = tsQuery
      ? await this.db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT a."id"
          FROM "Artist" a
          WHERE (
            a."searchVector" @@ to_tsquery('simple', ${tsQuery})
            OR similarity(a."name", ${q}) > 0.25
            OR a."name" ILIKE ${likePattern} ESCAPE '\'
          )
          ORDER BY (
            COALESCE(ts_rank_cd(a."searchVector", to_tsquery('simple', ${tsQuery})), 0) * 2.0
            + similarity(a."name", ${q}) * 1.5
            + LN(1 + GREATEST(a."followerCount" + a."monthlyListeners", 0)) * 0.25
          ) DESC
          LIMIT ${limit} OFFSET ${offset}
        `)
      : await this.db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT a."id"
          FROM "Artist" a
          WHERE (similarity(a."name", ${q}) > 0.25 OR a."name" ILIKE ${likePattern} ESCAPE '\')
          ORDER BY (
            similarity(a."name", ${q}) * 1.5
            + LN(1 + GREATEST(a."followerCount" + a."monthlyListeners", 0)) * 0.25
          ) DESC
          LIMIT ${limit} OFFSET ${offset}
        `)

    if (idRows.length === 0) return []

    const ids = idRows.map(r => r.id)
    const artists = await this.db.artist.findMany({
      where: { id: { in: ids } },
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
    })

    const byId = new Map(artists.map(a => [a.id, a]))
    return ids.flatMap(id => {
      const item = byId.get(id)
      return item ? [item] : []
    })
  }

  private async searchAlbums(q: string, tsQuery: string | null, likePattern: string, limit: number, offset: number) {
    const idRows = tsQuery
      ? await this.db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT al."id"
          FROM "Album" al
          WHERE al."status" = 'published'
            AND (
              al."searchVector" @@ to_tsquery('simple', ${tsQuery})
              OR similarity(al."title", ${q}) > 0.25
              OR al."title" ILIKE ${likePattern} ESCAPE '\'
            )
          ORDER BY (
            COALESCE(ts_rank_cd(al."searchVector", to_tsquery('simple', ${tsQuery})), 0) * 2.0
            + similarity(al."title", ${q}) * 1.5
          ) DESC, al."publishedAt" DESC NULLS LAST
          LIMIT ${limit} OFFSET ${offset}
        `)
      : await this.db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT al."id"
          FROM "Album" al
          WHERE al."status" = 'published'
            AND (similarity(al."title", ${q}) > 0.25 OR al."title" ILIKE ${likePattern} ESCAPE '\')
          ORDER BY similarity(al."title", ${q}) DESC
          LIMIT ${limit} OFFSET ${offset}
        `)

    if (idRows.length === 0) return []

    const ids = idRows.map(r => r.id)
    const albums = await this.db.album.findMany({
      where: { id: { in: ids } },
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
        artist: { select: { id: true, name: true, slug: true, avatar: true } },
      },
    })

    const byId = new Map(albums.map(a => [a.id, a]))
    return ids.flatMap(id => {
      const item = byId.get(id)
      return item ? [item] : []
    })
  }

  private async searchPlaylists(q: string, tsQuery: string | null, likePattern: string, limit: number, offset: number) {
    const idRows = tsQuery
      ? await this.db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT pl."id"
          FROM "Playlist" pl
          WHERE pl."visibility" = 'public'
            AND (
              pl."searchVector" @@ to_tsquery('simple', ${tsQuery})
              OR similarity(pl."name", ${q}) > 0.25
              OR pl."name" ILIKE ${likePattern} ESCAPE '\'
            )
          ORDER BY (
            COALESCE(ts_rank_cd(pl."searchVector", to_tsquery('simple', ${tsQuery})), 0) * 2.0
            + similarity(pl."name", ${q}) * 1.5
            + LN(1 + GREATEST(pl."followerCount", 0)) * 0.25
          ) DESC
          LIMIT ${limit} OFFSET ${offset}
        `)
      : await this.db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT pl."id"
          FROM "Playlist" pl
          WHERE pl."visibility" = 'public'
            AND (similarity(pl."name", ${q}) > 0.25 OR pl."name" ILIKE ${likePattern} ESCAPE '\')
          ORDER BY (
            similarity(pl."name", ${q}) * 1.5
            + LN(1 + GREATEST(pl."followerCount", 0)) * 0.25
          ) DESC
          LIMIT ${limit} OFFSET ${offset}
        `)

    if (idRows.length === 0) return []

    const ids = idRows.map(r => r.id)
    const playlists = await this.db.playlist.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        description: true,
        cover: true,
        blurhash: true,
        color: true,
        trackCount: true,
        durationMs: true,
        followerCount: true,
        owner: { select: { id: true, username: true, displayName: true, avatar: true } },
      },
    })

    const byId = new Map(playlists.map(p => [p.id, p]))
    return ids.flatMap(id => {
      const item = byId.get(id)
      return item ? [item] : []
    })
  }
}
