import { DatabaseService } from '@app/database'
import { BUCKETS, StorageService } from '@app/storage'
import { Queue } from 'bullmq'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { Role, TrackStatus } from 'generated/prisma/enums'
import { MediaService } from './media.service'
import {
  ForbiddenMediaActionError,
  InvalidUploadPathError,
  TrackAlreadyProcessingError,
  UnsupportedMediaExtensionError,
} from './utils/errors'

describe('MediaService', () => {
  let db: DeepMockProxy<DatabaseService>
  let storage: jest.Mocked<StorageService>
  let audioQueue: jest.Mocked<Queue>
  let imageQueue: jest.Mocked<Queue>
  let service: MediaService

  const admin = { id: 'admin_1', role: Role.admin }
  const uploaderA = { id: 'up_a', role: Role.uploader }
  const uploaderB = { id: 'up_b', role: Role.uploader }
  const listener = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    storage = {
      createSignedUploadUrl: jest.fn().mockResolvedValue({
        signedUrl: 'https://supabase.test/upload',
        token: 'tok',
        path: 'temp/audio/trk_1-abc.mp3',
      }),
    } as unknown as jest.Mocked<StorageService>
    audioQueue = { add: jest.fn().mockResolvedValue({}) } as unknown as jest.Mocked<Queue>
    imageQueue = { add: jest.fn().mockResolvedValue({}) } as unknown as jest.Mocked<Queue>
    service = new MediaService(db, storage, audioQueue as any, imageQueue as any)
  })

  it('rejects unsupported extensions and non-owner uploaders on createCatalogUploadUrl()', async () => {
    await expect(
      service.createCatalogUploadUrl({ kind: 'audio', targetId: 'trk_1', ext: 'exe' }, admin),
    ).rejects.toThrow(UnsupportedMediaExtensionError)

    db.album.findUnique.mockResolvedValue({ id: 'alb_1', uploadedById: 'up_a' } as any)
    await expect(
      service.createCatalogUploadUrl({ kind: 'album_cover', targetId: 'alb_1', ext: 'png' }, uploaderB),
    ).rejects.toThrow(ForbiddenMediaActionError)

    await service.createCatalogUploadUrl({ kind: 'album_cover', targetId: 'alb_1', ext: 'png' }, uploaderA)
    expect(storage.createSignedUploadUrl).toHaveBeenCalledWith(
      BUCKETS.UPLOADS,
      expect.stringMatching(/^temp\/album_cover\/alb_1-[0-9a-f-]+\.png$/),
    )
  })

  it('validates upload path prefix, rejects already-processing tracks, and queues deduped job', async () => {
    await expect(service.trackUploaded('trk_1', 'temp/audio/other-123.mp3', admin)).rejects.toThrow(
      InvalidUploadPathError,
    )

    db.track.findUnique.mockResolvedValueOnce({
      id: 'trk_1',
      status: TrackStatus.processing,
      uploadedById: 'admin_1',
      album: { uploadedById: 'admin_1' },
    } as any)

    await expect(service.trackUploaded('trk_1', 'temp/audio/trk_1-uuid.mp3', admin)).rejects.toThrow(
      TrackAlreadyProcessingError,
    )

    db.track.findUnique.mockResolvedValueOnce({
      id: 'trk_1',
      status: TrackStatus.pending,
      uploadedById: 'admin_1',
      album: { uploadedById: 'admin_1' },
    } as any)

    await service.trackUploaded('trk_1', 'temp/audio/trk_1-uuid.mp3', admin)

    expect(db.track.update).toHaveBeenCalledWith({
      where: { id: 'trk_1' },
      data: {
        status: TrackStatus.processing,
        sourcePath: 'temp/audio/trk_1-uuid.mp3',
        failureReason: null,
      },
    })
    expect(audioQueue.add).toHaveBeenCalledWith(
      'process-audio',
      { trackId: 'trk_1', path: 'temp/audio/trk_1-uuid.mp3', requestedBy: 'admin_1' },
      expect.objectContaining({ jobId: 'audio-trk_1', attempts: 3 }),
    )
  })

  it('enforces playlist ownership on playlistCoverUploaded()', async () => {
    db.playlist.findUnique.mockResolvedValue({ id: 'pl_1', ownerId: 'user_2' } as any)

    await expect(service.playlistCoverUploaded('pl_1', 'temp/playlist_cover/pl_1-abc.webp', listener)).rejects.toThrow(
      ForbiddenMediaActionError,
    )

    await service.playlistCoverUploaded('pl_1', 'temp/playlist_cover/pl_1-abc.webp', admin)
    expect(imageQueue.add).toHaveBeenCalledWith(
      'process-image',
      {
        kind: 'playlist_cover',
        targetId: 'pl_1',
        path: 'temp/playlist_cover/pl_1-abc.webp',
        requestedBy: 'admin_1',
      },
      expect.objectContaining({ attempts: 3 }),
    )
  })
})
