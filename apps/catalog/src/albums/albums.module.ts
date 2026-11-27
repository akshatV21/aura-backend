import { Module } from '@nestjs/common'
import { TracksModule } from '../tracks/tracks.module'
import { AlbumsController } from './albums.controller'
import { AlbumsService } from './albums.service'

@Module({
  imports: [TracksModule],
  controllers: [AlbumsController],
  providers: [AlbumsService],
})
export class AlbumsModule {}
