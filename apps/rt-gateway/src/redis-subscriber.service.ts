import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { REALTIME_CHANNEL, RealtimeDispatchPayload } from '@app/utils'
import Redis from 'ioredis'
import { RealtimeGateway } from './gateway.service'

@Injectable()
export class RedisSubscriberService implements OnModuleInit, OnModuleDestroy {
  private subscriberClient!: Redis
  private readonly logger = new Logger(RedisSubscriberService.name)

  constructor(
    private readonly config: ConfigService,
    private readonly gateway: RealtimeGateway,
  ) {}

  onModuleInit() {
    this.subscriberClient = new Redis(this.config.getOrThrow<string>('REDIS_URL'))

    void this.subscriberClient.subscribe(REALTIME_CHANNEL, err => {
      if (err) {
        this.logger.error(`Failed to subscribe to ${REALTIME_CHANNEL}: ${err.message}`)
        return
      }
      this.logger.log(`Subscribed to Redis channel: ${REALTIME_CHANNEL}`)
    })

    this.subscriberClient.on('message', (receivedChannel, message) => {
      if (receivedChannel !== REALTIME_CHANNEL) return

      try {
        const payload = JSON.parse(message) as Partial<RealtimeDispatchPayload>
        if (!payload.userId || !payload.event) return

        this.gateway.server.to(`user_${payload.userId}`).emit(payload.event, payload.data)
        this.logger.debug(`Routed '${payload.event}' to user_${payload.userId}`)
      } catch (error) {
        this.logger.error(`Error parsing Redis message: ${error instanceof Error ? error.message : String(error)}`)
      }
    })
  }

  async onModuleDestroy() {
    if (this.subscriberClient) {
      await this.subscriberClient.quit().catch(() => this.subscriberClient.disconnect())
    }
  }
}
