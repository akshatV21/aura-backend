import { Body, Controller, Delete, Get, Patch, Query } from '@nestjs/common'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { Role } from 'generated/prisma/enums'
import { TrackIdQueryDto } from './dtos/track-id-query.dto'
import { UpdateTrackDto } from './dtos/update-track.dto'
import { TracksService } from './tracks.service'

@Controller('tracks')
export class TracksController {
  constructor(private readonly tracksService: TracksService) {}

  @Get()
  @Auth()
  async httpGetTrack(@Query() query: TrackIdQueryDto, @AuthUser() user: User): HttpResponse {
    const track = await this.tracksService.byId(query.trackId, user)
    return { success: true, message: 'Track fetched successfully.', data: { track } }
  }

  @Patch()
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpUpdateTrack(
    @Query() query: TrackIdQueryDto,
    @Body() data: UpdateTrackDto,
    @AuthUser() user: User,
  ): HttpResponse {
    const track = await this.tracksService.update(query.trackId, data, user)
    return { success: true, message: 'Track updated successfully.', data: { track } }
  }

  @Delete()
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpDeleteTrack(@Query() query: TrackIdQueryDto, @AuthUser() user: User): HttpResponse {
    await this.tracksService.delete(query.trackId, user)
    return { success: true, message: 'Track deleted successfully.' }
  }
}
