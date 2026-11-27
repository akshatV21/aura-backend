import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { RedisModule } from '@nestjs-modules/ioredis'
import { AppLoggerModule, HealthModule, validateEnv } from '@app/utils'
import { RealtimeGateway } from './gateway.service'
import { PresenceService } from './presence.service'
import { RedisSubscriberService } from './redis-subscriber.service'

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    AppLoggerModule,
    RedisModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ type: 'single', url: config.getOrThrow<string>('REDIS_URL') }),
    }),
    HealthModule.forRoot({ service: 'rt-gateway', checkDb: false, checkRedis: true }),
  ],
  providers: [PresenceService, RealtimeGateway, RedisSubscriberService],
})
export class RtGatewayModule {}
