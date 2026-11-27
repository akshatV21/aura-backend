import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { DatabaseService } from '@app/database'
import { User } from '@app/utils'
import { AlbumStatus, TrackStatus } from 'generated/prisma/enums'
import Redis from 'ioredis'
import { COOCCURRENCE_TTL_SECONDS, DAILY_MIX_TTL_SECONDS, DEFAULT_REDIS_TOKEN, formatDayKey } from '../utils/constants'
import { serializeTrack } from '../utils/serializers'
import { TrackNeighbor, computeCoOccurrence, deterministicShuffle } from './cooccurrence'

@Injectable()
export class RecommendationsService {
  constructor(
    private readonly db: DatabaseService,
    @Inject(DEFAULT_REDIS_TOKEN) private readonly redis: Redis,
  ) {}

  async rebuildCoOccurrence(): Promise<{ indexedTracks: number }> {
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)

    const plays = await this.db.play.findMany({
      where: {
        counted: true,
        playedAt: { gte: since },
      },
      distinct: ['userId', 'trackId'],
      select: { userId: true, trackId: true },
      orderBy: { playedAt: 'desc' },
      take: 50_000,
    })

    const userTracks = new Map<string, Set<string>>()
    for (const row of plays) {
      let set = userTracks.get(row.userId)
      if (!set) {
        set = new Set()
        userTracks.set(row.userId, set)
      }
      set.add(row.trackId)
    }

    const similarityMap = computeCoOccurrence(userTracks, 20)

    for (const [trackId, neighbors] of similarityMap.entries()) {
      await this.redis.set(`recs:similar:${trackId}`, JSON.stringify(neighbors), 'EX', COOCCURRENCE_TTL_SECONDS)
    }

    return { indexedTracks: similarityMap.size }
  }

  async dailyMix(user: User, limit = 25) {
    const dayKey = formatDayKey(new Date())
    const cacheKey = `recs:daily-mix:${user.id}:${dayKey}`

    const cachedRaw = await this.redis.get(cacheKey)
    if (cachedRaw) {
      try {
        const cachedIds = JSON.parse(cachedRaw) as string[]
        if (Array.isArray(cachedIds) && cachedIds.length > 0) {
          const tracks = await this.hydrateTracksInOrder(cachedIds.slice(0, limit))
          return { date: dayKey, tracks }
        }
      } catch {
        // Ignore corrupt cache and recompute
      }
    }

    const [recentPlays, likedTracks] = await Promise.all([
      this.db.play.findMany({
        where: { userId: user.id, counted: true },
        orderBy: { playedAt: 'desc' },
        distinct: ['trackId'],
        take: 15,
        select: { trackId: true },
      }),
      this.db.likedTrack.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: { trackId: true },
      }),
    ])

    const seedIds = Array.from(new Set([...recentPlays.map(p => p.trackId), ...likedTracks.map(l => l.trackId)])).slice(
      0,
      25,
    )

    const seedQuota = Math.min(seedIds.length, Math.max(1, Math.round(limit * 0.4)))
    const selected = new Set<string>(seedIds.slice(0, seedQuota))

    if (seedIds.length > 0) {
      const similarRaws = await this.redis.mget(...seedIds.map(id => `recs:similar:${id}`))
      const neighborScores = new Map<string, number>()

      for (const raw of similarRaws) {
        if (!raw) continue
        try {
          const neighbors = JSON.parse(raw) as TrackNeighbor[]
          for (const n of neighbors) {
            if (!selected.has(n.trackId)) {
              neighborScores.set(n.trackId, (neighborScores.get(n.trackId) ?? 0) + n.score)
            }
          }
        } catch {
          continue
        }
      }

      const rankedNeighbors = Array.from(neighborScores.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([id]) => id)

      for (const id of rankedNeighbors) {
        if (selected.size >= limit) break
        selected.add(id)
      }
    }

    if (selected.size < limit) {
      const backfill = await this.db.track.findMany({
        where: {
          status: TrackStatus.ready,
          album: { status: AlbumStatus.published },
          ...(selected.size > 0 ? { id: { notIn: Array.from(selected) } } : {}),
        },
        orderBy: [{ playCount: 'desc' }, { createdAt: 'desc' }],
        take: limit - selected.size,
        select: { id: true },
      })

      for (const row of backfill) {
        selected.add(row.id)
      }
    }

    const orderedIds = deterministicShuffle(Array.from(selected), `${user.id}:${dayKey}`).slice(0, limit)

    if (orderedIds.length > 0) {
      await this.redis.set(cacheKey, JSON.stringify(orderedIds), 'EX', DAILY_MIX_TTL_SECONDS)
    }

    const tracks = await this.hydrateTracksInOrder(orderedIds)
    return { date: dayKey, tracks }
  }

  async trackRadio(trackId: string, limit = 20) {
    const seed = await this.db.track.findUnique({
      where: { id: trackId },
      select: {
        id: true,
        status: true,
        album: {
          select: {
            status: true,
            artistId: true,
            genres: { select: { genreId: true } },
          },
        },
      },
    })

    if (!seed || seed.status !== TrackStatus.ready || seed.album.status !== AlbumStatus.published) {
      throw new NotFoundException({
        success: false,
        error: 'TrackNotFound',
        message: 'Unable to find track.',
      })
    }

    const candidateIds: string[] = []
    const seen = new Set<string>([trackId])

    const similarRaw = await this.redis.get(`recs:similar:${trackId}`)
    if (similarRaw) {
      try {
        const neighbors = JSON.parse(similarRaw) as TrackNeighbor[]
        for (const n of neighbors) {
          if (!seen.has(n.trackId) && candidateIds.length < limit) {
            seen.add(n.trackId)
            candidateIds.push(n.trackId)
          }
        }
      } catch {
        // Ignore malformed cache
      }
    }

    if (candidateIds.length < limit) {
      const genreIds = seed.album.genres.map(g => g.genreId)
      const related = await this.db.track.findMany({
        where: {
          id: { notIn: Array.from(seen) },
          status: TrackStatus.ready,
          album: {
            status: AlbumStatus.published,
            OR: [
              { artistId: seed.album.artistId },
              ...(genreIds.length > 0 ? [{ genres: { some: { genreId: { in: genreIds } } } }] : []),
            ],
          },
        },
        orderBy: [{ playCount: 'desc' }, { createdAt: 'desc' }],
        take: limit - candidateIds.length,
        select: { id: true },
      })

      for (const row of related) {
        if (!seen.has(row.id)) {
          seen.add(row.id)
          candidateIds.push(row.id)
        }
      }
    }

    const tracks = await this.hydrateTracksInOrder(candidateIds)
    return { seedTrackId: trackId, tracks }
  }

  private async hydrateTracksInOrder(trackIds: string[]) {
    if (trackIds.length === 0) return []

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

    const byId = new Map(tracks.map(t => [t.id, serializeTrack(t)]))
    return trackIds.flatMap(id => {
      const item = byId.get(id)
      return item ? [item] : []
    })
  }
}
