import { ConfigService } from '@nestjs/config'
import { DatabaseService } from '@app/database'
import { BUCKETS, StorageService } from '@app/storage'
import { REALTIME_CHANNEL } from '@app/utils'
import { Job } from 'bullmq'
import { TrackStatus } from 'generated/prisma/enums'
import Redis from 'ioredis'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FfmpegService } from '../ffmpeg/ffmpeg.service'
import { AudioJobData } from '../utils/constants'
import { AudioProcessor } from './audio.processor'

describe('AudioProcessor', () => {
  let db: DeepMockProxy<DatabaseService>
  let storage: jest.Mocked<StorageService>
  let config: jest.Mocked<ConfigService>
  let ffmpeg: jest.Mocked<FfmpegService>
  let redis: jest.Mocked<Redis>
  let processor: AudioProcessor
  let hlsFixtureDir: string

  beforeEach(async () => {
    db = mockDeep<DatabaseService>()
    storage = {
      download: jest.fn().mockResolvedValue(Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00\x00\x00')),
      upload: jest.fn().mockResolvedValue({ path: 'ok' }),
      delete: jest.fn().mockResolvedValue(undefined),
      deleteMany: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<StorageService>
    config = {
      get: jest.fn().mockReturnValue('128k'),
    } as unknown as jest.Mocked<ConfigService>

    hlsFixtureDir = await mkdtemp(join(tmpdir(), 'aura-hls-fixture-'))
    const masterPath = join(hlsFixtureDir, 'master.m3u8')
    const segPath = join(hlsFixtureDir, 'seg_000.m4s')
    await writeFile(masterPath, '#EXTM3U\n')
    await writeFile(segPath, Buffer.from([1, 2, 3]))

    ffmpeg = {
      probeAudio: jest
        .fn()
        .mockResolvedValue({ durationMs: 180_000, codec: 'mp3', sampleRate: 44100, channels: 2, bitrate: 320_000 }),
      measureLoudness: jest.fn().mockResolvedValue(-11.5),
      transcodeToHls: jest.fn().mockResolvedValue({
        masterRelativePath: 'master.m3u8',
        files: [
          { localPath: masterPath, relativePath: 'master.m3u8', contentType: 'application/vnd.apple.mpegurl' },
          { localPath: segPath, relativePath: '128k/seg_000.m4s', contentType: 'audio/mp4' },
        ],
      }),
      generateWaveformPeaks: jest.fn().mockResolvedValue([0.1, 0.8, 0.4]),
    }

    redis = { publish: jest.fn().mockResolvedValue(1) } as unknown as jest.Mocked<Redis>
    processor = new AudioProcessor(db, storage, config, ffmpeg, redis)
  })

  afterEach(async () => {
    await rm(hlsFixtureDir, { recursive: true, force: true })
  })

  it('transcodes audio, uploads HLS + peaks, updates DB transactionally, and publishes track:ready', async () => {
    db.track.findUnique.mockResolvedValue({ id: 'trk_1', albumId: 'alb_1', status: TrackStatus.processing } as any)

    const tx = mockDeep<DatabaseService>()
    tx.track.aggregate.mockResolvedValue({ _count: { id: 3 }, _sum: { durationMs: 540_000 } } as any)
    db.$transaction.mockImplementation((cb: any) => cb(tx))

    const job = {
      id: 'job_1',
      data: { trackId: 'trk_1', path: 'temp/audio/trk_1-abc.mp3', requestedBy: 'admin_1' },
      attemptsMade: 0,
      opts: { attempts: 3 },
    } as unknown as Job<AudioJobData>

    await processor.process(job)

    expect(storage.upload).toHaveBeenCalledTimes(3)
    expect(tx.track.update).toHaveBeenCalledWith({
      where: { id: 'trk_1' },
      data: expect.objectContaining({
        status: TrackStatus.ready,
        durationMs: 180_000,
        loudness: -11.5,
        hlsPath: 'tracks/trk_1/master.m3u8',
        peaksPath: 'tracks/trk_1/peaks.json',
      }),
    })
    expect(tx.album.update).toHaveBeenCalledWith({
      where: { id: 'alb_1' },
      data: { trackCount: 3, durationMs: 540_000 },
    })
    expect(redis.publish).toHaveBeenCalledWith(REALTIME_CHANNEL, expect.stringContaining('"event":"track:ready"'))
    expect(storage.delete).toHaveBeenCalledWith(BUCKETS.UPLOADS, 'temp/audio/trk_1-abc.mp3')
  })

  it('rolls back uploaded audio and preserves temp upload on transient retryable failure', async () => {
    db.track.findUnique.mockResolvedValue({ id: 'trk_1', albumId: 'alb_1', status: TrackStatus.processing } as any)
    storage.upload.mockResolvedValueOnce({ path: 'ok' }).mockRejectedValueOnce(new Error('Storage 503'))

    const job = {
      id: 'job_1',
      data: { trackId: 'trk_1', path: 'temp/audio/trk_1-abc.mp3', requestedBy: 'admin_1' },
      attemptsMade: 0,
      opts: { attempts: 3 },
    } as unknown as Job<AudioJobData>

    await expect(processor.process(job)).rejects.toThrow('Storage 503')

    expect(storage.deleteMany).toHaveBeenCalledWith(BUCKETS.AUDIO, ['tracks/trk_1/master.m3u8'])
    expect(storage.delete).not.toHaveBeenCalled()
    expect(db.track.update).not.toHaveBeenCalled()
  })

  it('marks track failed, cleans temp upload, and publishes track:failed on final attempt', async () => {
    db.track.findUnique.mockResolvedValue({ id: 'trk_1', albumId: 'alb_1', status: TrackStatus.processing } as any)
    db.track.update.mockResolvedValue({ id: 'trk_1' } as any)
    storage.download.mockResolvedValue(Buffer.from('not-an-audio-file-at-all'))

    const job = {
      id: 'job_1',
      data: { trackId: 'trk_1', path: 'temp/audio/trk_1-abc.mp3', requestedBy: 'admin_1' },
      attemptsMade: 2,
      opts: { attempts: 3 },
    } as unknown as Job<AudioJobData>

    await expect(processor.process(job)).rejects.toThrow(/magic-byte/)

    expect(db.track.update).toHaveBeenCalledWith({
      where: { id: 'trk_1' },
      data: expect.objectContaining({ status: TrackStatus.failed }),
    })
    expect(storage.delete).toHaveBeenCalledWith(BUCKETS.UPLOADS, 'temp/audio/trk_1-abc.mp3')
    expect(redis.publish).toHaveBeenCalledWith(REALTIME_CHANNEL, expect.stringContaining('"event":"track:failed"'))
  })
})
