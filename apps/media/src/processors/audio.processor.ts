import { Inject, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Processor, WorkerHost } from '@nestjs/bullmq'
import { DatabaseService } from '@app/database'
import { BUCKETS, StorageService } from '@app/storage'
import { QUEUES, REALTIME_CHANNEL, safeEmit } from '@app/utils'
import { Job } from 'bullmq'
import { TrackStatus } from 'generated/prisma/enums'
import Redis from 'ioredis'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FfmpegService } from '../ffmpeg/ffmpeg.service'
import { parseBitrates } from '../ffmpeg/hls'
import { AudioJobData } from '../utils/constants'
import { isSupportedAudioBuffer } from '../utils/magic'

type AudioProcessStage =
  'INIT' | 'DOWNLOAD' | 'VALIDATE' | 'PROBE' | 'LOUDNESS' | 'TRANSCODE' | 'PEAKS' | 'UPLOAD' | 'DATABASE' | 'COMPLETED'

const DEFAULT_REDIS_TOKEN = 'default_IORedisModuleConnectionToken'

@Processor(QUEUES.AUDIO, { concurrency: 2 })
export class AudioProcessor extends WorkerHost {
  private readonly logger = new Logger(AudioProcessor.name)

  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    private readonly config: ConfigService,
    private readonly ffmpeg: FfmpegService,
    @Inject(DEFAULT_REDIS_TOKEN) private readonly redis: Redis,
  ) {
    super()
  }

  async process(job: Job<AudioJobData>): Promise<void> {
    const { trackId, path, requestedBy } = job.data
    this.logger.log(`Starting audio job ${job.id} for Track ${trackId}`)

    const track = await this.db.track.findUnique({
      where: { id: trackId },
      select: { id: true, albumId: true, status: true },
    })

    if (!track || track.status === TrackStatus.ready) {
      this.logger.warn(`Audio job ${job.id} skipped: Track ${trackId} not found or already ready`)
      return
    }

    let stage: AudioProcessStage = 'INIT'
    const uploadedPaths: string[] = []
    let workDir: string | null = null
    let succeeded = false

    try {
      stage = 'DOWNLOAD'
      const rawBuffer = await this.storage.download(BUCKETS.UPLOADS, path)

      stage = 'VALIDATE'
      if (!isSupportedAudioBuffer(rawBuffer)) {
        throw new Error('Uploaded file failed audio magic-byte validation.')
      }

      workDir = await mkdtemp(join(tmpdir(), 'aura-audio-'))
      const inputPath = join(workDir, 'source')
      const hlsDir = join(workDir, 'hls')
      await writeFile(inputPath, rawBuffer)

      stage = 'PROBE'
      const probe = await this.ffmpeg.probeAudio(inputPath)

      stage = 'LOUDNESS'
      const loudness = await this.ffmpeg.measureLoudness(inputPath)

      stage = 'TRANSCODE'
      const bitrates = parseBitrates(this.config.get<string>('HLS_BITRATES'))
      const hls = await this.ffmpeg.transcodeToHls(inputPath, hlsDir, bitrates)

      stage = 'PEAKS'
      const peaks = await this.ffmpeg.generateWaveformPeaks(inputPath)

      stage = 'UPLOAD'
      const { readFile } = await import('node:fs/promises')
      for (const file of hls.files) {
        const buffer = await readFile(file.localPath)
        const remotePath = `tracks/${trackId}/${file.relativePath}`
        await this.storage.upload(buffer, BUCKETS.AUDIO, remotePath, file.contentType)
        uploadedPaths.push(remotePath)
      }

      const peaksPath = `tracks/${trackId}/peaks.json`
      await this.storage.upload(
        Buffer.from(JSON.stringify(peaks), 'utf8'),
        BUCKETS.AUDIO,
        peaksPath,
        'application/json',
      )
      uploadedPaths.push(peaksPath)

      const hlsPath = `tracks/${trackId}/${hls.masterRelativePath}`

      stage = 'DATABASE'
      await this.db.$transaction(async tx => {
        await tx.track.update({
          where: { id: trackId },
          data: {
            status: TrackStatus.ready,
            durationMs: probe.durationMs,
            loudness,
            hlsPath,
            peaksPath,
            sourcePath: null,
            failureReason: null,
          },
        })

        const stats = await tx.track.aggregate({
          where: { albumId: track.albumId, status: TrackStatus.ready },
          _count: { id: true },
          _sum: { durationMs: true },
        })

        await tx.album.update({
          where: { id: track.albumId },
          data: {
            trackCount: stats._count.id,
            durationMs: stats._sum.durationMs ?? 0,
          },
        })
      })

      stage = 'COMPLETED'
      succeeded = true
      this.logger.log(`Processed audio for Track ${trackId} (${probe.durationMs}ms, ${loudness} LUFS)`)

      const eventPayload = JSON.stringify({
        userId: requestedBy,
        event: 'track:ready',
        data: { trackId, albumId: track.albumId, durationMs: probe.durationMs, loudness },
      })
      safeEmit(this.redis.publish(REALTIME_CHANNEL, eventPayload), this.logger, `track:ready ${trackId}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.logger.error(
        `Audio processing failed at stage [${stage}] for Track ${trackId}: ${message}`,
        error instanceof Error ? error.stack : undefined,
      )

      if (uploadedPaths.length > 0) {
        await this.storage.deleteMany(BUCKETS.AUDIO, uploadedPaths).catch(e => {
          this.logger.error(`Failed rolling back uploaded audio for Track ${trackId}: ${String(e)}`)
        })
      }

      const maxAttempts = job.opts.attempts ?? 1
      const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts

      if (isFinalAttempt) {
        try {
          await this.db.track.update({
            where: { id: trackId },
            data: {
              status: TrackStatus.failed,
              failureReason: message.slice(0, 500),
              sourcePath: null,
            },
          })
        } catch (e) {
          this.logger.error(`Failed marking Track ${trackId} as failed: ${String(e)}`)
        }

        await this.storage.delete(BUCKETS.UPLOADS, path).catch(() => undefined)

        const failedPayload = JSON.stringify({
          userId: requestedBy,
          event: 'track:failed',
          data: { trackId, albumId: track.albumId, reason: message.slice(0, 500) },
        })
        safeEmit(this.redis.publish(REALTIME_CHANNEL, failedPayload), this.logger, `track:failed ${trackId}`)
      }

      throw error
    } finally {
      if (workDir) {
        await rm(workDir, { recursive: true, force: true }).catch(() => undefined)
      }
      if (succeeded) {
        await this.storage.delete(BUCKETS.UPLOADS, path).catch(() => undefined)
      }
    }
  }
}
