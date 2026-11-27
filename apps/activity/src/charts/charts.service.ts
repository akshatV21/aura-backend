import { Inject, Injectable } from '@nestjs/common'
import { DatabaseService } from '@app/database'
import { AlbumStatus, TrackStatus } from 'generated/prisma/enums'
import Redis from 'ioredis'
import { DEFAULT_REDIS_TOKEN, TRENDING_CACHE_TTL_SECONDS, getRecentDayKeys } from '../utils/constants'
import { serializeTrack } from '../utils/serializers'
import { TrendingQueryDto } from './dtos/trending-query.dto'

@Injectable()
export class ChartsService {
  constructor(
    private readonly db: DatabaseService,
    @Inject(DEFAULT_REDIS_TOKEN) private readonly redis: Redis,
  ) {}

  async trending(query: TrendingQueryDto) {
    const days = query.days ?? 7
    const limit = query.limit ?? 20
    const mergedKey = `trending:merged:${days}d`

    const exists = await this.redis.exists(mergedKey)
    if (exists === 0) {
      const sourceKeys = getRecentDayKeys(days).map(day => `trending:${day}`)
      await this.redis.zunionstore(mergedKey, sourceKeys.length, ...sourceKeys)
      await this.redis.expire(mergedKey, TRENDING_CACHE_TTL_SECONDS)
    }

    const rawPairs = await this.redis.zrevrange(mergedKey, 0, limit - 1, 'WITHSCORES')
    const ranked: Array<{ trackId: string; score: number }> = []
    for (let i = 0; i < rawPairs.length; i += 2) {
      ranked.push({ trackId: rawPairs[i], score: Number(rawPairs[i + 1]) })
    }

    if (ranked.length === 0) {
      const fallback = await this.db.track.findMany({
        where: {
          status: TrackStatus.ready,
          album: { status: AlbumStatus.published },
        },
        orderBy: [{ playCount: 'desc' }, { createdAt: 'desc' }],
        take: limit,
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

      return fallback.map(track => ({
        track: serializeTrack(track),
        trendingScore: Number(track.playCount),
      }))
    }

    const trackIds = ranked.map(r => r.trackId)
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

    return ranked.flatMap(item => {
      const track = trackById.get(item.trackId)
      if (!track) return []
      return [{ track: serializeTrack(track), trendingScore: item.score }]
    })
  }
}
