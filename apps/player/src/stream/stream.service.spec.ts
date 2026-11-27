import { DatabaseService } from '@app/database'
import { BUCKETS, StorageService } from '@app/storage'
import { AlbumStatus, Role, TrackStatus } from 'generated/prisma/enums'
import Redis from 'ioredis'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { PLAYLIST_CACHE_TTL_SECONDS, SIGNED_URL_TTL_SECONDS } from '../utils/constants'
import { InvalidQualityError, TrackNotStreamableError } from '../utils/errors'
import { StreamService } from './stream.service'

describe('StreamService', () => {
  let db: DeepMockProxy<DatabaseService>
  let storage: jest.Mocked<StorageService>
  let redis: jest.Mocked<Redis>
  let service: StreamService

  const listener = { id: 'user_1', role: Role.user }
  const admin = { id: 'admin_1', role: Role.admin }

  const readyTrack = {
    id: 'trk_1',
    status: TrackStatus.ready,
    durationMs: 180_000,
    loudness: -12.3,
    hlsPath: 'tracks/trk_1/master.m3u8',
    peaksPath: 'tracks/trk_1/peaks.json',
    uploadedById: 'admin_1',
    album: { status: AlbumStatus.published, uploadedById: 'admin_1' },
  }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    storage = {
      createSignedUrl: jest.fn().mockResolvedValue('https://cdn.test/peaks.json?sig=1'),
      createSignedUrls: jest.fn().mockResolvedValue([
        { path: 'tracks/trk_1/128k/init.mp4', signedUrl: 'https://cdn.test/init.mp4?sig=1' },
        { path: 'tracks/trk_1/128k/seg_000.m4s', signedUrl: 'https://cdn.test/seg_000.m4s?sig=2' },
      ]),
      download: jest.fn(),
    } as unknown as jest.Mocked<StorageService>
    redis = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue('OK'),
    } as unknown as jest.Mocked<Redis>
    service = new StreamService(db, storage, redis)
  })

  it('hides draft or non-ready tracks from regular users while allowing admin', async () => {
    db.track.findUnique.mockResolvedValue({
      ...readyTrack,
      album: { status: AlbumStatus.draft, uploadedById: 'admin_1' },
    } as any)

    await expect(service.getStreamInfo('trk_1', listener)).rejects.toThrow(TrackNotStreamableError)

    const info = await service.getStreamInfo('trk_1', admin)
    expect(info.masterUrl).toBe('/api/player/stream/master.m3u8?trackId=trk_1')
    expect(info.peaksUrl).toBe('https://cdn.test/peaks.json?sig=1')
  })

  it('rewrites master playlist variants with trackId and quality query params and caches it', async () => {
    db.track.findUnique.mockResolvedValue(readyTrack as any)
    storage.download.mockResolvedValue(
      Buffer.from('#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-STREAM-INF:BANDWIDTH=128000\n128k/index.m3u8\n'),
    )

    const m3u8 = await service.getMasterPlaylist('trk_1', listener)

    expect(m3u8).toContain('index.m3u8?trackId=trk_1&quality=128k')
    expect(redis.set).toHaveBeenCalledWith('stream:master:trk_1', m3u8, 'EX', PLAYLIST_CACHE_TTL_SECONDS)
  })

  it('returns cached variant playlist without calling Storage API on Redis hit', async () => {
    db.track.findUnique.mockResolvedValue(readyTrack as any)
    redis.get.mockResolvedValue('#EXTM3U\nhttps://cached.cdn/seg.m4s\n')

    const m3u8 = await service.getVariantPlaylist('trk_1', '128k', listener)
    expect(m3u8).toContain('https://cached.cdn/seg.m4s')
    expect(storage.download).not.toHaveBeenCalled()
    expect(storage.createSignedUrls).not.toHaveBeenCalled()
  })

  it('batch-signs variant segments and caches rewritten playlist on cache miss', async () => {
    db.track.findUnique.mockResolvedValue(readyTrack as any)
    storage.download.mockResolvedValue(Buffer.from('#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:6.0,\nseg_000.m4s\n'))

    const m3u8 = await service.getVariantPlaylist('trk_1', '128k', listener)

    expect(storage.createSignedUrls).toHaveBeenCalledWith(
      BUCKETS.AUDIO,
      ['tracks/trk_1/128k/init.mp4', 'tracks/trk_1/128k/seg_000.m4s'],
      SIGNED_URL_TTL_SECONDS,
    )
    expect(m3u8).toContain('#EXT-X-MAP:URI="https://cdn.test/init.mp4?sig=1"')
    expect(m3u8).toContain('https://cdn.test/seg_000.m4s?sig=2')
    expect(redis.set).toHaveBeenCalledWith('stream:variant:trk_1:128k', m3u8, 'EX', PLAYLIST_CACHE_TTL_SECONDS)
  })

  it('rejects unsupported quality labels', async () => {
    await expect(service.getVariantPlaylist('trk_1', '999k', listener)).rejects.toThrow(InvalidQualityError)
  })
})
