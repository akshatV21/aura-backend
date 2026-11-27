import Redis from 'ioredis'
import { PRESENCE_ONLINE_KEY, PresenceService } from './presence.service'

describe('PresenceService', () => {
  let redis: jest.Mocked<Redis>
  let service: PresenceService

  beforeEach(() => {
    redis = {
      sadd: jest.fn().mockResolvedValue(1),
      srem: jest.fn().mockResolvedValue(1),
      scard: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(1),
      hset: jest.fn().mockResolvedValue(1),
      hget: jest.fn().mockResolvedValue(null),
      hdel: jest.fn().mockResolvedValue(1),
      hgetall: jest.fn().mockResolvedValue({}),
    } as unknown as jest.Mocked<Redis>

    service = new PresenceService(redis)
  })

  it('registers connection in presence set and device hash', async () => {
    const now = Date.now()
    redis.hgetall.mockResolvedValue({
      dev_1: JSON.stringify({ id: 'dev_1', name: 'Web', type: 'web', socketId: 'sock_1', lastSeenAt: now }),
    })

    const res = await service.registerConnection('user_1', 'sock_1', {
      deviceId: 'dev_1',
      deviceName: 'Web',
      deviceType: 'web',
    })

    expect(res.deviceId).toBe('dev_1')
    expect(res.devices).toHaveLength(1)
    expect(redis.sadd).toHaveBeenCalledWith(PRESENCE_ONLINE_KEY, 'user_1')
    expect(redis.hset).toHaveBeenCalledWith('devices:user_1', 'dev_1', expect.any(String))
  })

  it('keeps user online while other sockets remain, and removes on last socket disconnect', async () => {
    redis.scard.mockResolvedValueOnce(1).mockResolvedValueOnce(0)

    await service.unregisterConnection('user_1', 'sock_1', 'dev_1')
    expect(redis.srem).not.toHaveBeenCalledWith(PRESENCE_ONLINE_KEY, 'user_1')

    await service.unregisterConnection('user_1', 'sock_2', 'dev_2')
    expect(redis.srem).toHaveBeenCalledWith(PRESENCE_ONLINE_KEY, 'user_1')
  })

  it('filters out stale devices in getActiveDevices()', async () => {
    const now = Date.now()
    redis.hgetall.mockResolvedValue({
      fresh: JSON.stringify({ id: 'fresh', name: 'A', type: 'web', socketId: 's1', lastSeenAt: now - 10_000 }),
      stale: JSON.stringify({ id: 'stale', name: 'B', type: 'web', socketId: 's2', lastSeenAt: now - 300_000 }),
    })

    const devices = await service.getActiveDevices('user_1')
    expect(devices.map(d => d.id)).toEqual(['fresh'])
  })
})
