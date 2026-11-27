import { Controller, Get, Query } from '@nestjs/common'
import { Auth, AuthUser, CursorPaginationDto, HttpResponse, User } from '@app/utils'
import { TopQueryDto } from './dtos/top-query.dto'
import { HistoryService } from './history.service'

@Controller('me')
@Auth()
export class HistoryController {
  constructor(private readonly historyService: HistoryService) {}

  @Get('recently-played')
  async httpGetRecentlyPlayed(@Query() query: CursorPaginationDto, @AuthUser() user: User): HttpResponse {
    const res = await this.historyService.recentlyPlayed(query, user)
    return { success: true, message: 'Recently played fetched successfully.', data: res }
  }

  @Get('top/tracks')
  async httpGetTopTracks(@Query() query: TopQueryDto, @AuthUser() user: User): HttpResponse {
    const tracks = await this.historyService.topTracks(query, user)
    return { success: true, message: 'Top tracks fetched successfully.', data: { tracks } }
  }

  @Get('top/artists')
  async httpGetTopArtists(@Query() query: TopQueryDto, @AuthUser() user: User): HttpResponse {
    const artists = await this.historyService.topArtists(query, user)
    return { success: true, message: 'Top artists fetched successfully.', data: { artists } }
  }
}
