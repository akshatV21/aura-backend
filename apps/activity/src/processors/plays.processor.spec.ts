import { DatabaseService } from '@app/database'
import { REALTIME_CHANNEL } from '@app/utils'
import { Job } from 'bullmq'
import { ContextType } from 'generated/prisma/enums'
import Redis from 'ioredis'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import {
  LISTENERS_ACTIVE_ARTISTS_KEY,
  PLAYS_BUFFER_KEY,
  PRESENCE_ONLINE_KEY,
  PlayEventJobData,
} from '../utils/constants'
import { PlaysProcessor } from './plays.processor'

describe('PlaysProcessor', () => {
  let db: DeepMockProxy<DatabaseService>
  let redis: jest.Mocked<Redis>
  let processor: PlaysProcessor

  const basePayload: PlayEventJobData = {
    userId: 'user_1',
    trackId: 'trk_1',
    artistId: 'art_1',
    durationMs: 180_000,
    msPlayed: 35_000,
    reason: 'end',
    contextType: ContextType.album,
    contextId: 'alb_1',
    playedAt: '2026-11-26T10:00:00.000Z',
  }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    db.play.create.mockResolvedValue({ id: BigInt(1) } as any)
    db.userFollow.findMany.mockResolvedValue([])
    redis = {
      set: jest.fn().mockResolvedValue('OK'),
      hincrby: jest.fn().mockResolvedValue(1),
      pfadd: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(1),
      sadd: jest.fn().mockResolvedValue(1),
      zincrby: jest.fn().mockResolvedValue('1'),
      smismember: jest.fn().mockResolvedValue([]),
      publish: jest.fn().mockResolvedValue(1),
    } as unknown as jest.Mocked<Redis>
    processor = new PlaysProcessor(db, redis)
  })

  it('records history with counted=false when msPlayed is below 30s', async () => {
    const res = await processor.process({
      id: 'j1',
      data: { ...basePayload, msPlayed: 15_000 },
    } as Job<PlayEventJobData>)

    expect(res).toEqual({ counted: false })
    expect(db.play.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ counted: false, msPlayed: 15_000 }),
    })
    expect(redis.set).not.toHaveBeenCalled()
    expect(redis.hincrby).not.toHaveBeenCalled()
  })

  it('qualifies short tracks at >= 80% duration', async () => {
    const res = await processor.process({
      id: 'j2',
      data: { ...basePayload, durationMs: 20_000, msPlayed: 17_000 },
    } as Job<PlayEventJobData>)

    expect(res).toEqual({ counted: true })
    expect(redis.hincrby).toHaveBeenCalledWith(PLAYS_BUFFER_KEY, 'trk_1', 1)
  })

  it('counts qualified play on first listen and updates buffer, HLL, and trending', async () => {
    const res = await processor.process({ id: 'j3', data: basePayload } as Job<PlayEventJobData>)

    expect(res).toEqual({ counted: true })
    expect(redis.set).toHaveBeenCalledWith('play:dedupe:user_1:trk_1', '1', 'EX', 180, 'NX')
    expect(db.play.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ counted: true }),
    })
    expect(redis.hincrby).toHaveBeenCalledWith(PLAYS_BUFFER_KEY, 'trk_1', 1)
    expect(redis.pfadd).toHaveBeenCalledWith('listeners:art_1:20261126', 'user_1')
    expect(redis.sadd).toHaveBeenCalledWith(LISTENERS_ACTIVE_ARTISTS_KEY, 'art_1')
    expect(redis.zincrby).toHaveBeenCalledWith('trending:20261126', 1, 'trk_1')
  })

  it('records counted=false when Redis SET NX deduplicates repeat within track duration', async () => {
    ;(redis.set as jest.Mock).mockResolvedValueOnce(null)

    const res = await processor.process({ id: 'j4', data: basePayload } as Job<PlayEventJobData>)

    expect(res).toEqual({ counted: false })
    expect(db.play.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ counted: false }),
    })
    expect(redis.hincrby).not.toHaveBeenCalled()
  })

  it('fans out friend:activity only to followers who are currently online', async () => {
    db.userFollow.findMany.mockResolvedValue([{ followerId: 'f_online' }, { followerId: 'f_offline' }] as any)
    redis.smismember.mockResolvedValue([1, 0])
    db.user.findUnique.mockResolvedValue({ id: 'user_1', username: 'alice', displayName: 'Alice', avatar: null } as any)
    db.track.findUnique.mockResolvedValue({
      id: 'trk_1',
      title: 'Song',
      album: { id: 'alb_1', title: 'LP', cover: null },
      artists: [],
    } as any)

    await processor.fanOutFriendActivity('user_1', 'trk_1', new Date('2026-11-26T10:00:00.000Z'))

    expect(redis.smismember).toHaveBeenCalledWith(PRESENCE_ONLINE_KEY, 'f_online', 'f_offline')
    expect(redis.publish).toHaveBeenCalledTimes(1)
    expect(redis.publish).toHaveBeenCalledWith(REALTIME_CHANNEL, expect.stringContaining('"userId":"f_online"'))
  })
})
