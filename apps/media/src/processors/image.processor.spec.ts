import { DatabaseService } from '@app/database'
import { BUCKETS, StorageService } from '@app/storage'
import { Job } from 'bullmq'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import sharp from 'sharp'
import { ImageJobData } from '../utils/constants'
import { ImageProcessor } from './image.processor'

describe('ImageProcessor', () => {
  let db: DeepMockProxy<DatabaseService>
  let storage: jest.Mocked<StorageService>
  let processor: ImageProcessor
  let pngBuffer: Buffer

  beforeAll(async () => {
    pngBuffer = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 220, g: 40, b: 80 } },
    })
      .png()
      .toBuffer()
  })

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    storage = {
      download: jest.fn().mockResolvedValue(pngBuffer),
      upload: jest.fn().mockResolvedValue({ path: 'ok' }),
      delete: jest.fn().mockResolvedValue(undefined),
      deleteMany: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<StorageService>
    processor = new ImageProcessor(db, storage)
  })

  it('converts image to WebP variants, computes blurhash + hex color, updates album, and cleans old cover', async () => {
    db.album.findUnique.mockResolvedValue({ cover: 'processed/album_cover/oldhash' } as any)
    db.album.update.mockResolvedValue({ id: 'alb_1' } as any)

    const job = {
      id: 'img_1',
      data: { kind: 'album_cover', targetId: 'alb_1', path: 'temp/album_cover/alb_1-1.png', requestedBy: 'admin_1' },
      attemptsMade: 0,
      opts: { attempts: 3 },
    } as unknown as Job<ImageJobData>

    await processor.process(job)

    expect(storage.upload).toHaveBeenCalledTimes(3)
    expect(storage.upload).toHaveBeenCalledWith(
      expect.any(Buffer),
      BUCKETS.IMAGES,
      expect.stringMatching(/^processed\/album_cover\/[0-9a-f]{16}-lg\.webp$/),
      'image/webp',
    )
    expect(db.album.update).toHaveBeenCalledWith({
      where: { id: 'alb_1' },
      data: {
        cover: expect.stringMatching(/^processed\/album_cover\/[0-9a-f]{16}$/),
        blurhash: expect.any(String),
        color: expect.stringMatching(/^#[0-9a-f]{6}$/),
      },
    })
    expect(storage.deleteMany).toHaveBeenCalledWith(BUCKETS.IMAGES, [
      'processed/album_cover/oldhash-sm.webp',
      'processed/album_cover/oldhash-md.webp',
      'processed/album_cover/oldhash-lg.webp',
    ])
    expect(storage.delete).toHaveBeenCalledWith(BUCKETS.UPLOADS, 'temp/album_cover/alb_1-1.png')
  })

  it('rolls back uploaded variants and rethrows on storage failure', async () => {
    db.album.findUnique.mockResolvedValue({ cover: null } as any)
    storage.upload.mockResolvedValueOnce({ path: 'ok' }).mockRejectedValueOnce(new Error('Upload failed'))

    const job = {
      id: 'img_2',
      data: { kind: 'album_cover', targetId: 'alb_1', path: 'temp/album_cover/alb_1-2.png', requestedBy: 'admin_1' },
      attemptsMade: 0,
      opts: { attempts: 3 },
    } as unknown as Job<ImageJobData>

    await expect(processor.process(job)).rejects.toThrow('Upload failed')

    expect(storage.deleteMany).toHaveBeenCalledWith(
      BUCKETS.IMAGES,
      expect.arrayContaining([expect.stringMatching(/^processed\/album_cover\/[0-9a-f]{16}-sm\.webp$/)]),
    )
    expect(storage.delete).not.toHaveBeenCalled()
  })
})
