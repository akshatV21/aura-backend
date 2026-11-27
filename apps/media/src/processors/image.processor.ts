import { Logger } from '@nestjs/common'
import { Processor, WorkerHost } from '@nestjs/bullmq'
import { DatabaseService } from '@app/database'
import { BUCKETS, StorageService } from '@app/storage'
import { QUEUES } from '@app/utils'
import { encode } from 'blurhash'
import { Job } from 'bullmq'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import {
  BANNER_IMAGE_VARIANTS,
  ImageJobData,
  ImageKind,
  ImageVariantSpec,
  MAX_IMAGE_DIMENSION,
  SQUARE_IMAGE_VARIANTS,
} from '../utils/constants'

type ImageProcessStage = 'INIT' | 'DOWNLOAD' | 'VALIDATE' | 'TRANSFORM' | 'UPLOAD' | 'DATABASE' | 'COMPLETED'

@Processor(QUEUES.IMAGE, { concurrency: 4 })
export class ImageProcessor extends WorkerHost {
  private readonly logger = new Logger(ImageProcessor.name)

  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
  ) {
    super()
  }

  async process(job: Job<ImageJobData>): Promise<void> {
    const { kind, targetId, path } = job.data
    this.logger.log(`Starting image job ${job.id} (${kind} -> ${targetId})`)

    const previousPrefix = await this.fetchPreviousPrefix(kind, targetId)
    if (previousPrefix === undefined) {
      this.logger.warn(`Image job ${job.id} skipped: ${kind} target ${targetId} not found`)
      return
    }

    let stage: ImageProcessStage = 'INIT'
    const uploadedPaths: string[] = []
    let succeeded = false

    try {
      stage = 'DOWNLOAD'
      const rawBuffer = await this.storage.download(BUCKETS.UPLOADS, path)
      const hash = createHash('sha256').update(rawBuffer).digest('hex').slice(0, 16)

      stage = 'VALIDATE'
      const image = sharp(rawBuffer).rotate()
      const metadata = await image.metadata()
      if (!metadata.width || !metadata.height) {
        throw new Error('Invalid image file: could not read dimensions.')
      }
      if (metadata.width > MAX_IMAGE_DIMENSION || metadata.height > MAX_IMAGE_DIMENSION) {
        throw new Error(
          `Image dimensions ${metadata.width}x${metadata.height} exceed max ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION}.`,
        )
      }

      stage = 'TRANSFORM'
      const { data: rawPixels, info } = await image
        .clone()
        .resize(32, 32, { fit: 'inside' })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })

      const blurhash = encode(new Uint8ClampedArray(rawPixels), info.width, info.height, 4, 4)

      const stats = await image.clone().stats()
      const color = this.toHexColor(stats.dominant)

      const variants: readonly ImageVariantSpec[] =
        kind === 'artist_banner' ? BANNER_IMAGE_VARIANTS : SQUARE_IMAGE_VARIANTS

      const rendered = await Promise.all(
        variants.map(async variant => {
          const buffer = await image
            .clone()
            .resize({
              width: variant.width,
              height: variant.height,
              fit: 'cover',
              position: 'entropy',
            })
            .webp({ quality: 82 })
            .toBuffer()

          return { name: variant.name, buffer }
        }),
      )

      stage = 'UPLOAD'
      const prefix = `processed/${kind}/${hash}`
      for (const variant of rendered) {
        const remotePath = `${prefix}-${variant.name}.webp`
        await this.storage.upload(variant.buffer, BUCKETS.IMAGES, remotePath, 'image/webp')
        uploadedPaths.push(remotePath)
      }

      stage = 'DATABASE'
      await this.updateTargetRecord(kind, targetId, prefix, blurhash, color)

      if (previousPrefix && previousPrefix !== prefix) {
        const oldPaths = variants.map(v => `${previousPrefix}-${v.name}.webp`)
        await this.storage.deleteMany(BUCKETS.IMAGES, oldPaths).catch(() => undefined)
      }

      stage = 'COMPLETED'
      succeeded = true
      this.logger.log(`Processed image (${kind}) for ${targetId}: ${prefix}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.logger.error(
        `Image processing failed at stage [${stage}] for ${kind}:${targetId}: ${message}`,
        error instanceof Error ? error.stack : undefined,
      )

      if (uploadedPaths.length > 0) {
        await this.storage.deleteMany(BUCKETS.IMAGES, uploadedPaths).catch(e => {
          this.logger.error(`Failed rolling back image uploads for ${kind}:${targetId}: ${String(e)}`)
        })
      }

      const maxAttempts = job.opts.attempts ?? 1
      if (job.attemptsMade + 1 >= maxAttempts) {
        await this.storage.delete(BUCKETS.UPLOADS, path).catch(() => undefined)
      }

      throw error
    } finally {
      if (succeeded) {
        await this.storage.delete(BUCKETS.UPLOADS, path).catch(() => undefined)
      }
    }
  }

  private toHexColor(dominant: { r: number; g: number; b: number }): string {
    const hex = [dominant.r, dominant.g, dominant.b]
      .map(c =>
        Math.max(0, Math.min(255, Math.round(c)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
    return `#${hex}`
  }

  private async fetchPreviousPrefix(kind: ImageKind, targetId: string): Promise<string | null | undefined> {
    switch (kind) {
      case 'user_avatar': {
        const user = await this.db.user.findUnique({ where: { id: targetId }, select: { avatar: true } })
        return user ? user.avatar : undefined
      }
      case 'artist_avatar': {
        const artist = await this.db.artist.findUnique({ where: { id: targetId }, select: { avatar: true } })
        return artist ? artist.avatar : undefined
      }
      case 'artist_banner': {
        const artist = await this.db.artist.findUnique({ where: { id: targetId }, select: { banner: true } })
        return artist ? artist.banner : undefined
      }
      case 'album_cover': {
        const album = await this.db.album.findUnique({ where: { id: targetId }, select: { cover: true } })
        return album ? album.cover : undefined
      }
      case 'playlist_cover': {
        const playlist = await this.db.playlist.findUnique({ where: { id: targetId }, select: { cover: true } })
        return playlist ? playlist.cover : undefined
      }
    }
  }

  private async updateTargetRecord(
    kind: ImageKind,
    targetId: string,
    prefix: string,
    blurhash: string,
    color: string,
  ): Promise<void> {
    switch (kind) {
      case 'user_avatar':
        await this.db.user.update({ where: { id: targetId }, data: { avatar: prefix } })
        return
      case 'artist_avatar':
        await this.db.artist.update({ where: { id: targetId }, data: { avatar: prefix, blurhash, color } })
        return
      case 'artist_banner':
        await this.db.artist.update({ where: { id: targetId }, data: { banner: prefix, blurhash, color } })
        return
      case 'album_cover':
        await this.db.album.update({ where: { id: targetId }, data: { cover: prefix, blurhash, color } })
        return
      case 'playlist_cover':
        await this.db.playlist.update({ where: { id: targetId }, data: { cover: prefix, blurhash, color } })
        return
    }
  }
}
