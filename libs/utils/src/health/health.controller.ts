import { Inject, Injectable, Optional, ServiceUnavailableException, Controller, Get } from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'
import { DatabaseService } from '@app/database'
import Redis from 'ioredis'
import { Auth } from '../auth/auth.decorator'
import { HEALTH_OPTIONS_KEY } from '../constants'
import { HealthModuleOptions, HttpResponse } from '../types'

const DEFAULT_REDIS_TOKEN = 'default_IORedisModuleConnectionToken'

@Injectable()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(HEALTH_OPTIONS_KEY) private readonly options: HealthModuleOptions,
    @Optional() private readonly db?: DatabaseService,
    @Optional() @Inject(DEFAULT_REDIS_TOKEN) private readonly redis?: Redis,
  ) {}

  @Get()
  @Auth({ isOpen: true })
  @SkipThrottle()
  async httpCheck(): HttpResponse<{
    service: string
    status: string
    checks: Record<string, string>
  }> {
    const checks: Record<string, string> = {}
    let healthy = true

    if (this.options.checkDb) {
      try {
        if (!this.db) throw new Error('DatabaseService not registered')
        await this.db.$queryRaw`SELECT 1`
        checks.database = 'up'
      } catch {
        checks.database = 'down'
        healthy = false
      }
    }

    if (this.options.checkRedis) {
      try {
        if (!this.redis) throw new Error('Redis client not registered')
        const pong = await this.redis.ping()
        if (pong !== 'PONG') throw new Error(`Unexpected PING reply: ${String(pong)}`)
        checks.redis = 'up'
      } catch {
        checks.redis = 'down'
        healthy = false
      }
    }

    if (!healthy) {
      throw new ServiceUnavailableException({
        success: false,
        error: 'ServiceUnhealthy',
        message: 'One or more dependencies are unavailable.',
        data: { service: this.options.service, status: 'degraded', checks },
      })
    }

    return {
      success: true,
      message: 'Service is healthy.',
      data: {
        service: this.options.service,
        status: 'ok',
        checks,
      },
    }
  }
}
