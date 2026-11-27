import { Inject, Injectable, Logger } from '@nestjs/common'
import { Processor, WorkerHost } from '@nestjs/bullmq'
import { DatabaseService } from '@app/database'
import { QUEUES, REALTIME_CHANNEL, safeEmit } from '@app/utils'
import { Job } from 'bullmq'
import Redis from 'ioredis'
import {
  DAILY_METRIC_TTL_SECONDS,
  DEFAULT_REDIS_TOKEN,
  LISTENERS_ACTIVE_ARTISTS_KEY,
  PLAYS_BUFFER_KEY,
  PLAY_DEDUPE_MIN_SECONDS,
  PRESENCE_ONLINE_KEY,
  PlayEventJobData,
  computeQualificationThresholdMs,
  formatDayKey,
} from '../utils/constants'

@Injectable()
@Processor(QUEUES.PLAYS, { concurrency: 5 })
export class PlaysProcessor extends WorkerHost {
  private readonly logger = new Logger(PlaysProcessor.name)

  constructor(
    private readonly db: DatabaseService,
    @Inject(DEFAULT_REDIS_TOKEN) private readonly redis: Redis,
  ) {
    super()
  }

  async process(job: Job<PlayEventJobData>): Promise<{ counted: boolean }> {
    const { userId, trackId, artistId, durationMs, msPlayed, contextType, contextId, playedAt } = job.data

    try {
      const playedAtDate = new Date(playedAt)
      const thresholdMs = computeQualificationThresholdMs(durationMs)
      const meetsDuration = msPlayed >= thresholdMs

      let counted = false
      if (meetsDuration) {
        const dedupeTtl = Math.max(PLAY_DEDUPE_MIN_SECONDS, Math.ceil(durationMs / 1000))
        const dedupeKey = `play:dedupe:${userId}:${trackId}`
        const acquired = await this.redis.set(dedupeKey, '1', 'EX', dedupeTtl, 'NX')
        counted = acquired === 'OK'
      }

      await this.db.play.create({
        data: {
          userId,
          trackId,
          msPlayed,
          counted,
          contextType,
          contextId,
          playedAt: playedAtDate,
        },
      })

      if (counted) {
        const dayKey = formatDayKey(playedAtDate)
        const listenersKey = `listeners:${artistId}:${dayKey}`
        const trendingKey = `trending:${dayKey}`

        await Promise.all([
          this.redis.hincrby(PLAYS_BUFFER_KEY, trackId, 1),
          this.redis.pfadd(listenersKey, userId),
          this.redis.expire(listenersKey, DAILY_METRIC_TTL_SECONDS),
          this.redis.sadd(LISTENERS_ACTIVE_ARTISTS_KEY, artistId),
          this.redis.zincrby(trendingKey, 1, trackId),
          this.redis.expire(trendingKey, DAILY_METRIC_TTL_SECONDS),
        ])

        safeEmit(
          this.fanOutFriendActivity(userId, trackId, playedAtDate),
          this.logger,
          `friend:activity ${userId}:${trackId}`,
        )
      }

      return { counted }
    } catch (error) {
      this.logger.error(
        `Failed processing play job ${job.id} for Track ${trackId}: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      )
      throw error
    }
  }

  async fanOutFriendActivity(userId: string, trackId: string, playedAt: Date): Promise<void> {
    const followers = await this.db.userFollow.findMany({
      where: { followingId: userId },
      select: { followerId: true },
    })
    if (followers.length === 0) return

    const followerIds = followers.map(f => f.followerId)
    const onlineFlags = await this.redis.smismember(PRESENCE_ONLINE_KEY, ...followerIds)
    const onlineFollowerIds = followerIds.filter((_, idx) => onlineFlags[idx] === 1)
    if (onlineFollowerIds.length === 0) return

    const [actor, track] = await Promise.all([
      this.db.user.findUnique({
        where: { id: userId },
        select: { id: true, username: true, displayName: true, avatar: true },
      }),
      this.db.track.findUnique({
        where: { id: trackId },
        select: {
          id: true,
          title: true,
          album: { select: { id: true, title: true, cover: true } },
          artists: {
            orderBy: { order: 'asc' },
            take: 1,
            select: { artist: { select: { id: true, name: true, slug: true } } },
          },
        },
      }),
    ])

    if (!actor || !track) return

    const payloadData = {
      user: actor,
      track,
      playedAt: playedAt.toISOString(),
    }

    await Promise.all(
      onlineFollowerIds.map(followerId =>
        this.redis.publish(
          REALTIME_CHANNEL,
          JSON.stringify({
            userId: followerId,
            event: 'friend:activity',
            data: payloadData,
          }),
        ),
      ),
    )
  }
}
