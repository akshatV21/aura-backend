import { Injectable } from '@nestjs/common'
import { DatabaseService } from '@app/database'
import { CursorPaginationDto, User } from '@app/utils'
import { AlbumStatus, Prisma, TrackStatus } from 'generated/prisma/client'
import { getRangeStartDate } from '../utils/constants'
import { InvalidCursorError } from '../utils/errors'
import { serializeTrack } from '../utils/serializers'
import { TopQueryDto } from './dtos/top-query.dto'

@Injectable()
export class HistoryService {
  constructor(private readonly db: DatabaseService) {}

  async recentlyPlayed(query: CursorPaginationDto, user: User) {
    const limit = query.limit ?? 20

    let cursorId: bigint | undefined
    if (query.cursor !== undefined) {
      if (!/^\d+$/.test(query.cursor)) throw new InvalidCursorError()
      cursorId = BigInt(query.cursor)
      if (cursorId <= 0n) throw new InvalidCursorError()
    }

    const rows = await this.db.play.findMany({
      where: { userId: user.id },
      cursor: cursorId !== undefined ? { id: cursorId } : undefined,
      orderBy: { id: 'desc' },
      take: limit + 1,
      include: {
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
    })

    let nextCursor: string | null = null
    if (rows.length > limit) {
      const next = rows.pop()!
      nextCursor = next.id.toString()
    }

    return {
      plays: rows.map(row => ({
        id: row.id.toString(),
        msPlayed: row.msPlayed,
        counted: row.counted,
        contextType: row.contextType,
        contextId: row.contextId,
        playedAt: row.playedAt,
        track: serializeTrack(row.track),
      })),
      cursor: nextCursor,
    }
  }

  async topTracks(query: TopQueryDto, user: User) {
    const range = query.range ?? 'short'
    const limit = query.limit ?? 20
    const since = getRangeStartDate(range)

    const grouped = await this.db.play.groupBy({
      by: ['trackId'],
      where: {
        userId: user.id,
        counted: true,
        ...(since ? { playedAt: { gte: since } } : {}),
      },
      _count: { id: true },
      _sum: { msPlayed: true },
      orderBy: { _count: { id: 'desc' } },
      take: limit,
    })

    if (grouped.length === 0) return []

    const trackIds = grouped.map(g => g.trackId)
    const tracks = await this.db.track.findMany({
      where: {
        id: { in: trackIds },
        status: TrackStatus.ready,
        album: { status: AlbumStatus.published },
      },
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
    })

    const trackById = new Map(tracks.map(t => [t.id, t]))

    return grouped.flatMap(g => {
      const track = trackById.get(g.trackId)
      if (!track) return []
      return [
        {
          track: serializeTrack(track),
          playCount: g._count.id,
          msPlayed: g._sum.msPlayed ?? 0,
        },
      ]
    })
  }

  async topArtists(query: TopQueryDto, user: User) {
    const range = query.range ?? 'short'
    const limit = query.limit ?? 20
    const since = getRangeStartDate(range)

    const sinceClause = since ? Prisma.sql`AND p."playedAt" >= ${since}` : Prisma.empty

    const rows = await this.db.$queryRaw<Array<{ artistId: string; playCount: bigint }>>(Prisma.sql`
      SELECT ta."artistId" AS "artistId", COUNT(*)::bigint AS "playCount"
      FROM "Play" p
      INNER JOIN "TrackArtist" ta ON ta."trackId" = p."trackId"
      WHERE p."userId" = ${user.id}
        AND p."counted" = true
        ${sinceClause}
      GROUP BY ta."artistId"
      ORDER BY COUNT(*) DESC
      LIMIT ${limit}
    `)

    if (rows.length === 0) return []

    const artistIds = rows.map(r => r.artistId)
    const artists = await this.db.artist.findMany({
      where: { id: { in: artistIds } },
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

    const artistById = new Map(artists.map(a => [a.id, a]))

    return rows.flatMap(row => {
      const artist = artistById.get(row.artistId)
      if (!artist) return []
      return [{ artist, playCount: Number(row.playCount) }]
    })
  }
}
