import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { APP_GUARD } from '@nestjs/core'
import { ThrottlerGuard } from '@nestjs/throttler'
import { RedisModule } from '@nestjs-modules/ioredis'
import { DatabaseModule } from '@app/database'
import { AppLoggerModule, AppThrottlerModule, Authorize, HealthModule, QUEUES, validateEnv } from '@app/utils'
import { ChartsModule } from './charts/charts.module'
import { HistoryModule } from './history/history.module'
import { ActivityMaintenanceProcessor } from './processors/activity-maintenance.processor'
import { ActivitySchedulerService } from './processors/activity-scheduler.service'
import { PlaysProcessor } from './processors/plays.processor'
import { RecommendationsModule } from './recommendations/recommendations.module'

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    AppLoggerModule,
    DatabaseModule,
    RedisModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ type: 'single', url: config.getOrThrow<string>('REDIS_URL') }),
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ connection: { url: config.getOrThrow<string>('REDIS_URL') } }),
    }),
    BullModule.registerQueue({ name: QUEUES.PLAYS }, { name: QUEUES.ACTIVITY }),
    AppThrottlerModule,
    HealthModule.forRoot({ service: 'activity', checkDb: true, checkRedis: true }),
    HistoryModule,
    ChartsModule,
    RecommendationsModule,
  ],
  providers: [
    PlaysProcessor,
    ActivityMaintenanceProcessor,
    ActivitySchedulerService,
    { provide: APP_GUARD, useClass: Authorize },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class ActivityModule {}
