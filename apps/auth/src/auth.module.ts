import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { APP_GUARD } from '@nestjs/core'
import { ThrottlerGuard } from '@nestjs/throttler'
import { RedisModule } from '@nestjs-modules/ioredis'
import { DatabaseModule } from '@app/database'
import { AppLoggerModule, AppThrottlerModule, Authorize, HealthModule, validateEnv } from '@app/utils'
import { AdminModule } from './admin/admin.module'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { UserModule } from './user/user.module'

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    AppLoggerModule,
    DatabaseModule,
    RedisModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ type: 'single', url: config.getOrThrow<string>('REDIS_URL') }),
    }),
    AppThrottlerModule,
    HealthModule.forRoot({ service: 'auth', checkDb: true, checkRedis: true }),
    UserModule,
    AdminModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    { provide: APP_GUARD, useClass: Authorize },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AuthModule {}
