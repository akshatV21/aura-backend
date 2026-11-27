import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { APP_GUARD } from '@nestjs/core'
import { ThrottlerGuard } from '@nestjs/throttler'
import { RedisModule } from '@nestjs-modules/ioredis'
import { DatabaseModule } from '@app/database'
import { StorageModule } from '@app/storage'
import { AppLoggerModule, AppThrottlerModule, Authorize, HealthModule, validateEnv } from '@app/utils'
import { PlayEventsModule } from './events/play-events.module'
import { PlayerStateModule } from './state/player-state.module'
import { StreamModule } from './stream/stream.module'

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    AppLoggerModule,
    DatabaseModule,
    StorageModule,
    RedisModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ type: 'single', url: config.getOrThrow<string>('REDIS_URL') }),
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ connection: { url: config.getOrThrow<string>('REDIS_URL') } }),
    }),
    AppThrottlerModule,
    HealthModule.forRoot({ service: 'player', checkDb: true, checkRedis: true }),
    StreamModule,
    PlayEventsModule,
    PlayerStateModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: Authorize },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class PlayerModule {}
