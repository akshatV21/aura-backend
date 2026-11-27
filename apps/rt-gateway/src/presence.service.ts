import { Inject, Injectable } from '@nestjs/common'
import Redis from 'ioredis'

const DEFAULT_REDIS_TOKEN = 'default_IORedisModuleConnectionToken'
export const PRESENCE_ONLINE_KEY = 'presence:online'
export const PRESENCE_TTL_SECONDS = 300
export const DEVICE_STALE_MS = 2 * 60 * 1000

export interface DeviceInfo {
  id: string
  name: string
  type: string
  socketId: string
  lastSeenAt: number
}

export interface ConnectionMeta {
  deviceId?: string
  deviceName?: string
  deviceType?: string
}

@Injectable()
export class PresenceService {
  constructor(@Inject(DEFAULT_REDIS_TOKEN) private readonly redis: Redis) {}

  async registerConnection(userId: string, socketId: string, meta?: ConnectionMeta) {
    const socketsKey = this.socketsKey(userId)
    const devicesKey = this.devicesKey(userId)
    const deviceId = meta?.deviceId?.trim() || socketId

    const device: DeviceInfo = {
      id: deviceId,
      name: meta?.deviceName?.trim() || 'Aura Player',
      type: meta?.deviceType?.trim() || 'web',
      socketId,
      lastSeenAt: Date.now(),
    }

    await Promise.all([
      this.redis.sadd(socketsKey, socketId),
      this.redis.expire(socketsKey, PRESENCE_TTL_SECONDS),
      this.redis.sadd(PRESENCE_ONLINE_KEY, userId),
      this.redis.hset(devicesKey, deviceId, JSON.stringify(device)),
      this.redis.expire(devicesKey, PRESENCE_TTL_SECONDS),
    ])

    return {
      deviceId,
      devices: await this.getActiveDevices(userId),
    }
  }

  async heartbeat(userId: string, socketId: string, deviceId: string): Promise<void> {
    const socketsKey = this.socketsKey(userId)
    const devicesKey = this.devicesKey(userId)
    const raw = await this.redis.hget(devicesKey, deviceId)

    let device: DeviceInfo
    if (raw) {
      try {
        device = { ...(JSON.parse(raw) as DeviceInfo), socketId, lastSeenAt: Date.now() }
      } catch {
        device = { id: deviceId, name: 'Aura Player', type: 'web', socketId, lastSeenAt: Date.now() }
      }
    } else {
      device = { id: deviceId, name: 'Aura Player', type: 'web', socketId, lastSeenAt: Date.now() }
    }

    await Promise.all([
      this.redis.hset(devicesKey, deviceId, JSON.stringify(device)),
      this.redis.expire(devicesKey, PRESENCE_TTL_SECONDS),
      this.redis.sadd(socketsKey, socketId),
      this.redis.expire(socketsKey, PRESENCE_TTL_SECONDS),
      this.redis.sadd(PRESENCE_ONLINE_KEY, userId),
    ])
  }

  async unregisterConnection(userId: string, socketId: string, deviceId?: string) {
    const socketsKey = this.socketsKey(userId)
    const devicesKey = this.devicesKey(userId)

    await this.redis.srem(socketsKey, socketId)
    if (deviceId) {
      await this.redis.hdel(devicesKey, deviceId)
    }

    const remainingSockets = await this.redis.scard(socketsKey)
    if (remainingSockets === 0) {
      await this.redis.srem(PRESENCE_ONLINE_KEY, userId)
    }

    return {
      remainingSockets,
      devices: await this.getActiveDevices(userId),
    }
  }

  async getActiveDevices(userId: string): Promise<DeviceInfo[]> {
    const rawDevices = await this.redis.hgetall(this.devicesKey(userId))
    const now = Date.now()
    const active: DeviceInfo[] = []

    for (const raw of Object.values(rawDevices)) {
      try {
        const parsed = JSON.parse(raw) as DeviceInfo
        if (now - parsed.lastSeenAt <= DEVICE_STALE_MS) {
          active.push(parsed)
        }
      } catch {
        continue
      }
    }

    return active
  }

  private socketsKey(userId: string) {
    return `presence:sockets:${userId}`
  }

  private devicesKey(userId: string) {
    return `devices:${userId}`
  }
}
