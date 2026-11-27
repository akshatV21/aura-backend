import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { APP_GUARD } from '@nestjs/core'
import { ThrottlerGuard } from '@nestjs/throttler'
import { RedisModule } from '@nestjs-modules/ioredis'
import { DatabaseModule } from '@app/database'
import { StorageModule } from '@app/storage'
import { AppLoggerModule, AppThrottlerModule, Authorize, HealthModule, QUEUES, validateEnv } from '@app/utils'
import { FfmpegService } from './ffmpeg/ffmpeg.service'
import { MediaController } from './media.controller'
import { MediaService } from './media.service'
import { AudioProcessor } from './processors/audio.processor'
import { ImageProcessor } from './processors/image.processor'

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
    BullModule.registerQueue({ name: QUEUES.AUDIO }, { name: QUEUES.IMAGE }),
    AppThrottlerModule,
    HealthModule.forRoot({ service: 'media', checkDb: true, checkRedis: true }),
  ],
  controllers: [MediaController],
  providers: [
    MediaService,
    FfmpegService,
    AudioProcessor,
    ImageProcessor,
    { provide: APP_GUARD, useClass: Authorize },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class MediaModule {}
