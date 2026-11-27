import { Inject, Injectable, Logger } from '@nestjs/common'
import { Processor, WorkerHost } from '@nestjs/bullmq'
import { DatabaseService } from '@app/database'
import { QUEUES } from '@app/utils'
import { Job } from 'bullmq'
import { Prisma } from 'generated/prisma/client'
import Redis from 'ioredis'
import { RecommendationsService } from '../recommendations/recommendations.service'
import {
  ACTIVITY_JOBS,
  DEFAULT_REDIS_TOKEN,
  LISTENERS_ACTIVE_ARTISTS_KEY,
  PLAYS_BUFFER_KEY,
  getRecentDayKeys,
} from '../utils/constants'

@Injectable()
@Processor(QUEUES.ACTIVITY, { concurrency: 1 })
export class ActivityMaintenanceProcessor extends WorkerHost {
  private readonly logger = new Logger(ActivityMaintenanceProcessor.name)

  constructor(
    private readonly db: DatabaseService,
    @Inject(DEFAULT_REDIS_TOKEN) private readonly redis: Redis,
    private readonly recommendations: RecommendationsService,
  ) {
    super()
  }

  async process(job: Job): Promise<unknown> {
    if (job.name === ACTIVITY_JOBS.FLUSH_PLAYS) {
      return this.flushPlayCounts(job.id ?? String(Date.now()))
    }
    if (job.name === ACTIVITY_JOBS.ROLLUP_MONTHLY_LISTENERS) {
      return this.rollupMonthlyListeners()
    }
    if (job.name === ACTIVITY_JOBS.BUILD_COOCCURRENCE) {
      return this.recommendations.rebuildCoOccurrence()
    }
    this.logger.warn(`Unknown activity job name '${job.name}'`)
    return null
  }

  async flushPlayCounts(flushId: string): Promise<{ flushedTracks: number; totalPlays: number }> {
    const tempKey = `${PLAYS_BUFFER_KEY}:flushing:${flushId}`

    try {
      await this.redis.rename(PLAYS_BUFFER_KEY, tempKey)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('no such key')) {
        return { flushedTracks: 0, totalPlays: 0 }
      }
      throw err
    }

    const rawEntries = await this.redis.hgetall(tempKey)
    const entries: Array<[string, number]> = []
    let totalPlays = 0

    for (const [trackId, countStr] of Object.entries(rawEntries)) {
      const delta = Number(countStr)
      if (Number.isInteger(delta) && delta > 0) {
        entries.push([trackId, delta])
        totalPlays += delta
      }
    }

    if (entries.length === 0) {
      await this.redis.del(tempKey)
      return { flushedTracks: 0, totalPlays: 0 }
    }

    try {
      const values = Prisma.join(entries.map(([id, delta]) => Prisma.sql`(${id}, ${delta}::bigint)`))

      await this.db.$executeRaw(Prisma.sql`
        UPDATE "Track" AS t
        SET "playCount" = t."playCount" + v.delta
        FROM (VALUES ${values}) AS v(id, delta)
        WHERE t.id = v.id
      `)

      await this.redis.del(tempKey)
      this.logger.debug(`Flushed ${totalPlays} plays across ${entries.length} tracks`)
      return { flushedTracks: entries.length, totalPlays }
    } catch (error) {
      await Promise.all(entries.map(([id, delta]) => this.redis.hincrby(PLAYS_BUFFER_KEY, id, delta))).catch(e => {
        this.logger.error(`Failed restoring buffered play counts: ${String(e)}`)
      })
      await this.redis.del(tempKey).catch(() => undefined)
      this.logger.error(
        `Play count flush failed: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      )
      throw error
    }
  }

  async rollupMonthlyListeners(): Promise<{ updatedArtists: number }> {
    const artistIds = await this.redis.smembers(LISTENERS_ACTIVE_ARTISTS_KEY)
    if (artistIds.length === 0) return { updatedArtists: 0 }

    const dayKeys = getRecentDayKeys(28)
    let updatedArtists = 0

    for (const artistId of artistIds) {
      const hllKeys = dayKeys.map(day => `listeners:${artistId}:${day}`)
      const count = await this.redis.pfcount(...hllKeys)

      await this.db.artist.updateMany({
        where: { id: artistId },
        data: { monthlyListeners: count },
      })

      if (count === 0) {
        await this.redis.srem(LISTENERS_ACTIVE_ARTISTS_KEY, artistId)
      }
      updatedArtists++
    }

    this.logger.log(`Rolled up monthly listeners for ${updatedArtists} artists`)
    return { updatedArtists }
  }
}
