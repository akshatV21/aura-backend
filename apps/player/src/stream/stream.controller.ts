import { Controller, Get, Header, Query } from '@nestjs/common'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { StreamTrackQueryDto } from './dtos/stream-track-query.dto'
import { StreamVariantQueryDto } from './dtos/stream-variant-query.dto'
import { StreamService } from './stream.service'

@Controller('player/stream')
export class StreamController {
  constructor(private readonly streamService: StreamService) {}

  @Get('master.m3u8')
  @Auth()
  @Header('Content-Type', 'application/vnd.apple.mpegurl')
  @Header('Cache-Control', 'private, max-age=300')
  async httpGetMasterPlaylist(@Query() query: StreamTrackQueryDto, @AuthUser() user: User): Promise<string> {
    return this.streamService.getMasterPlaylist(query.trackId, user)
  }

  @Get('index.m3u8')
  @Auth()
  @Header('Content-Type', 'application/vnd.apple.mpegurl')
  @Header('Cache-Control', 'private, max-age=300')
  async httpGetVariantPlaylist(@Query() query: StreamVariantQueryDto, @AuthUser() user: User): Promise<string> {
    return this.streamService.getVariantPlaylist(query.trackId, query.quality, user)
  }

  @Get()
  @Auth()
  async httpGetStreamInfo(@Query() query: StreamTrackQueryDto, @AuthUser() user: User): HttpResponse {
    const stream = await this.streamService.getStreamInfo(query.trackId, user)
    return { success: true, message: 'Stream metadata fetched successfully.', data: { stream } }
  }
}
