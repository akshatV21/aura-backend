import { InjectQueue } from '@nestjs/bullmq'
import { Injectable } from '@nestjs/common'
import { DatabaseService } from '@app/database'
import { BUCKETS, StorageService } from '@app/storage'
import { QUEUES, User } from '@app/utils'
import { Queue } from 'bullmq'
import { Role, TrackStatus } from 'generated/prisma/enums'
import { randomUUID } from 'node:crypto'
import { CatalogImageKind, CatalogImageUploadedDto } from './dtos/catalog-image-uploaded.dto'
import { CreateUploadUrlDto } from './dtos/upload-url.dto'
import {
  AUDIO_EXTENSIONS,
  AudioJobData,
  CatalogUploadKind,
  IMAGE_EXTENSIONS,
  ImageJobData,
  ImageKind,
} from './utils/constants'
import {
  ForbiddenMediaActionError,
  InvalidUploadPathError,
  MediaTargetNotFoundError,
  TrackAlreadyProcessingError,
  UnsupportedMediaExtensionError,
} from './utils/errors'

const JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2000 },
  removeOnComplete: true,
  removeOnFail: { count: 100 },
} as const

@Injectable()
export class MediaService {
  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    @InjectQueue(QUEUES.AUDIO) private readonly audioQueue: Queue<AudioJobData>,
    @InjectQueue(QUEUES.IMAGE) private readonly imageQueue: Queue<ImageJobData>,
  ) {}

  async createCatalogUploadUrl(data: CreateUploadUrlDto, user: User) {
    if (data.kind === 'audio') {
      if (!(AUDIO_EXTENSIONS as readonly string[]).includes(data.ext)) {
        throw new UnsupportedMediaExtensionError(data.ext)
      }
    } else if (!(IMAGE_EXTENSIONS as readonly string[]).includes(data.ext)) {
      throw new UnsupportedMediaExtensionError(data.ext)
    }

    await this.assertCatalogTargetAccess(data.kind, data.targetId, user)

    const path = `temp/${data.kind}/${data.targetId}-${randomUUID()}.${data.ext}`
    return this.storage.createSignedUploadUrl(BUCKETS.UPLOADS, path)
  }

  async trackUploaded(trackId: string, path: string, user: User) {
    const expectedPrefix = `temp/audio/${trackId}-`
    if (!path.startsWith(expectedPrefix)) {
      throw new InvalidUploadPathError()
    }

    const track = await this.db.track.findUnique({
      where: { id: trackId },
      select: {
        id: true,
        status: true,
        uploadedById: true,
        album: { select: { uploadedById: true } },
      },
    })
    if (!track) throw new MediaTargetNotFoundError('Track was not found.')

    this.assertOwnerOrAdmin(track.uploadedById ?? track.album.uploadedById, user)

    if (track.status === TrackStatus.processing) {
      throw new TrackAlreadyProcessingError()
    }

    await this.db.track.update({
      where: { id: trackId },
      data: {
        status: TrackStatus.processing,
        sourcePath: path,
        failureReason: null,
      },
    })

    await this.audioQueue.add(
      'process-audio',
      { trackId, path, requestedBy: user.id },
      { ...JOB_OPTIONS, jobId: `audio-${trackId}` },
    )
  }

  async catalogImageUploaded(data: CatalogImageUploadedDto, user: User) {
    const expectedPrefix = `temp/${data.kind}/${data.targetId}-`
    if (!data.path.startsWith(expectedPrefix)) {
      throw new InvalidUploadPathError()
    }

    await this.assertCatalogTargetAccess(data.kind, data.targetId, user)

    await this.enqueueImage(data.kind, data.targetId, data.path, user.id)
  }

  async createAvatarUploadUrl(ext: string, user: User) {
    const path = `temp/user_avatar/${user.id}-${randomUUID()}.${ext}`
    return this.storage.createSignedUploadUrl(BUCKETS.UPLOADS, path)
  }

  async avatarUploaded(path: string, user: User) {
    const expectedPrefix = `temp/user_avatar/${user.id}-`
    if (!path.startsWith(expectedPrefix)) {
      throw new InvalidUploadPathError()
    }

    await this.enqueueImage('user_avatar', user.id, path, user.id)
  }

  async createPlaylistCoverUploadUrl(playlistId: string, ext: string, user: User) {
    await this.assertPlaylistAccess(playlistId, user)

    const path = `temp/playlist_cover/${playlistId}-${randomUUID()}.${ext}`
    return this.storage.createSignedUploadUrl(BUCKETS.UPLOADS, path)
  }

  async playlistCoverUploaded(playlistId: string, path: string, user: User) {
    const expectedPrefix = `temp/playlist_cover/${playlistId}-`
    if (!path.startsWith(expectedPrefix)) {
      throw new InvalidUploadPathError()
    }

    await this.assertPlaylistAccess(playlistId, user)

    await this.enqueueImage('playlist_cover', playlistId, path, user.id)
  }

  private async enqueueImage(kind: ImageKind, targetId: string, path: string, requestedBy: string) {
    await this.imageQueue.add('process-image', { kind, targetId, path, requestedBy }, JOB_OPTIONS)
  }

  private async assertCatalogTargetAccess(kind: CatalogUploadKind | CatalogImageKind, targetId: string, user: User) {
    if (kind === 'audio') {
      const track = await this.db.track.findUnique({
        where: { id: targetId },
        select: { id: true, uploadedById: true, album: { select: { uploadedById: true } } },
      })
      if (!track) throw new MediaTargetNotFoundError('Track was not found.')
      this.assertOwnerOrAdmin(track.uploadedById ?? track.album.uploadedById, user)
      return
    }

    if (kind === 'album_cover') {
      const album = await this.db.album.findUnique({
        where: { id: targetId },
        select: { id: true, uploadedById: true },
      })
      if (!album) throw new MediaTargetNotFoundError('Album was not found.')
      this.assertOwnerOrAdmin(album.uploadedById, user)
      return
    }

    const artist = await this.db.artist.findUnique({
      where: { id: targetId },
      select: { id: true, uploadedById: true },
    })
    if (!artist) throw new MediaTargetNotFoundError('Artist was not found.')
    this.assertOwnerOrAdmin(artist.uploadedById, user)
  }

  private async assertPlaylistAccess(playlistId: string, user: User) {
    const playlist = await this.db.playlist.findUnique({
      where: { id: playlistId },
      select: { id: true, ownerId: true },
    })
    if (!playlist) throw new MediaTargetNotFoundError('Playlist was not found.')

    if (user.role !== Role.admin && playlist.ownerId !== user.id) {
      throw new ForbiddenMediaActionError()
    }
  }

  private assertOwnerOrAdmin(uploadedById: string | null, user: User) {
    if (user.role === Role.admin) return
    if (user.role === Role.uploader && uploadedById === user.id) return
    throw new ForbiddenMediaActionError()
  }
}
