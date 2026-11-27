import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { APP_GUARD } from '@nestjs/core'
import { ThrottlerGuard } from '@nestjs/throttler'
import { RedisModule } from '@nestjs-modules/ioredis'
import { DatabaseModule } from '@app/database'
import { StorageModule } from '@app/storage'
import { AppLoggerModule, AppThrottlerModule, Authorize, HealthModule, validateEnv } from '@app/utils'
import { AlbumsModule } from './albums/albums.module'
import { ArtistsModule } from './artists/artists.module'
import { BrowseModule } from './browse/browse.module'
import { GenresModule } from './genres/genres.module'
import { SearchModule } from './search/search.module'
import { TracksModule } from './tracks/tracks.module'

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
    AppThrottlerModule,
    HealthModule.forRoot({ service: 'catalog', checkDb: true, checkRedis: true }),
    GenresModule,
    ArtistsModule,
    TracksModule,
    AlbumsModule,
    BrowseModule,
    SearchModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: Authorize },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class CatalogModule {}
