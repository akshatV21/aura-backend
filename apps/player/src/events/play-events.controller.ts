import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { PlayEventDto } from './dtos/play-event.dto'
import { PlayEventsService } from './play-events.service'

@Controller('player/events')
export class PlayEventsController {
  constructor(private readonly playEventsService: PlayEventsService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Auth()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async httpRecordPlayEvent(@Body() data: PlayEventDto, @AuthUser() user: User): HttpResponse {
    await this.playEventsService.ingest(data, user)
    return { success: true, message: 'Play event accepted.' }
  }
}
