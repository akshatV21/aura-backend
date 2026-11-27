import { Inject, Injectable } from '@nestjs/common'
import { DatabaseService } from '@app/database'
import { BUCKETS, StorageService } from '@app/storage'
import { User } from '@app/utils'
import { AlbumStatus, Role, TrackStatus } from 'generated/prisma/enums'
import Redis from 'ioredis'
import {
  ALLOWED_QUALITIES,
  DEFAULT_REDIS_TOKEN,
  PLAYLIST_CACHE_TTL_SECONDS,
  SIGNED_URL_TTL_SECONDS,
  StreamQuality,
} from '../utils/constants'
import { InvalidQualityError, TrackNotStreamableError } from '../utils/errors'
import { extractPlaylistAssets, rewriteMasterPlaylist, rewriteVariantPlaylist } from './hls-rewriter'

export interface StreamableTrack {
  id: string
  durationMs: number | null
  loudness: number | null
  hlsPath: string
  peaksPath: string | null
}

@Injectable()
export class StreamService {
  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    @Inject(DEFAULT_REDIS_TOKEN) private readonly redis: Redis,
  ) {}

  async assertStreamableTrack(trackId: string, user: User): Promise<StreamableTrack> {
    const track = await this.db.track.findUnique({
      where: { id: trackId },
      select: {
        id: true,
        status: true,
        durationMs: true,
        loudness: true,
        hlsPath: true,
        peaksPath: true,
        uploadedById: true,
        album: {
          select: {
            status: true,
            uploadedById: true,
          },
        },
      },
    })

    if (!track || track.status !== TrackStatus.ready || !track.hlsPath) {
      throw new TrackNotStreamableError()
    }

    if (track.album.status !== AlbumStatus.published) {
      const isAdmin = user.role === Role.admin
      const isOwnerUploader =
        user.role === Role.uploader && (track.uploadedById === user.id || track.album.uploadedById === user.id)

      if (!isAdmin && !isOwnerUploader) {
        throw new TrackNotStreamableError()
      }
    }

    return {
      id: track.id,
      durationMs: track.durationMs,
      loudness: track.loudness,
      hlsPath: track.hlsPath,
      peaksPath: track.peaksPath,
    }
  }

  async getStreamInfo(trackId: string, user: User) {
    const track = await this.assertStreamableTrack(trackId, user)

    let peaksUrl: string | null = null
    if (track.peaksPath) {
      const cacheKey = `stream:peaks:${trackId}`
      peaksUrl = await this.redis.get(cacheKey)
      if (!peaksUrl) {
        peaksUrl = await this.storage.createSignedUrl(BUCKETS.AUDIO, track.peaksPath, SIGNED_URL_TTL_SECONDS)
        await this.redis.set(cacheKey, peaksUrl, 'EX', PLAYLIST_CACHE_TTL_SECONDS)
      }
    }

    return {
      trackId: track.id,
      masterUrl: `/api/player/stream/master.m3u8?trackId=${encodeURIComponent(track.id)}`,
      durationMs: track.durationMs,
      loudness: track.loudness,
      peaksUrl,
    }
  }

  async getMasterPlaylist(trackId: string, user: User): Promise<string> {
    const track = await this.assertStreamableTrack(trackId, user)

    const cacheKey = `stream:master:${trackId}`
    const cached = await this.redis.get(cacheKey)
    if (cached) return cached

    const buffer = await this.storage.download(BUCKETS.AUDIO, track.hlsPath)
    const playlist = rewriteMasterPlaylist(buffer.toString('utf8'), trackId)

    await this.redis.set(cacheKey, playlist, 'EX', PLAYLIST_CACHE_TTL_SECONDS)
    return playlist
  }

  async getVariantPlaylist(trackId: string, quality: string, user: User): Promise<string> {
    if (!(ALLOWED_QUALITIES as readonly string[]).includes(quality)) {
      throw new InvalidQualityError(quality)
    }
    const validQuality = quality as StreamQuality

    await this.assertStreamableTrack(trackId, user)

    const cacheKey = `stream:variant:${trackId}:${validQuality}`
    const cached = await this.redis.get(cacheKey)
    if (cached) return cached

    const baseDir = `tracks/${trackId}/${validQuality}`
    const buffer = await this.storage.download(BUCKETS.AUDIO, `${baseDir}/index.m3u8`)
    const rawPlaylist = buffer.toString('utf8')

    const assets = extractPlaylistAssets(rawPlaylist)
    const signedUrlByFilename = new Map<string, string>()

    if (assets.length > 0) {
      const paths = assets.map(filename => `${baseDir}/${filename}`)
      const signedResults = await this.storage.createSignedUrls(BUCKETS.AUDIO, paths, SIGNED_URL_TTL_SECONDS)

      for (const item of signedResults) {
        const filename = item.path.slice(baseDir.length + 1)
        signedUrlByFilename.set(filename, item.signedUrl)
      }
    }

    const rewritten = rewriteVariantPlaylist(rawPlaylist, signedUrlByFilename)
    await this.redis.set(cacheKey, rewritten, 'EX', PLAYLIST_CACHE_TTL_SECONDS)
    return rewritten
  }
}
