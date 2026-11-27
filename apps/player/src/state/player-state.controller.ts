import { Body, Controller, Delete, Get, Post, Put } from '@nestjs/common'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { PlayDto } from './dtos/play.dto'
import { QueueDto } from './dtos/queue.dto'
import { RepeatDto } from './dtos/repeat.dto'
import { SeekDto } from './dtos/seek.dto'
import { ShuffleDto } from './dtos/shuffle.dto'
import { TransferDto } from './dtos/transfer.dto'
import { VolumeDto } from './dtos/volume.dto'
import { PlayerStateService } from './player-state.service'

@Controller('player')
@Auth()
export class PlayerStateController {
  constructor(private readonly stateService: PlayerStateService) {}

  @Get('state')
  async httpGetState(@AuthUser() user: User): HttpResponse {
    const res = await this.stateService.getState(user)
    return { success: true, message: 'Player state fetched successfully.', data: res }
  }

  @Put('play')
  async httpPlay(@Body() data: PlayDto, @AuthUser() user: User): HttpResponse {
    const res = await this.stateService.play(data, user)
    return { success: true, message: 'Playback started.', data: res }
  }

  @Put('pause')
  async httpPause(@AuthUser() user: User): HttpResponse {
    const res = await this.stateService.pause(user)
    return { success: true, message: 'Playback paused.', data: res }
  }

  @Put('seek')
  async httpSeek(@Body() data: SeekDto, @AuthUser() user: User): HttpResponse {
    const res = await this.stateService.seek(data.positionMs, user)
    return { success: true, message: 'Playback seeked.', data: res }
  }

  @Put('next')
  async httpNext(@AuthUser() user: User): HttpResponse {
    const res = await this.stateService.next(user)
    return { success: true, message: 'Skipped to next track.', data: res }
  }

  @Put('previous')
  async httpPrevious(@AuthUser() user: User): HttpResponse {
    const res = await this.stateService.previous(user)
    return { success: true, message: 'Moved to previous track.', data: res }
  }

  @Put('shuffle')
  async httpSetShuffle(@Body() data: ShuffleDto, @AuthUser() user: User): HttpResponse {
    const res = await this.stateService.setShuffle(data.shuffle, user)
    return { success: true, message: 'Shuffle state updated.', data: res }
  }

  @Put('repeat')
  async httpSetRepeat(@Body() data: RepeatDto, @AuthUser() user: User): HttpResponse {
    const res = await this.stateService.setRepeat(data.repeat, user)
    return { success: true, message: 'Repeat mode updated.', data: res }
  }

  @Put('volume')
  async httpSetVolume(@Body() data: VolumeDto, @AuthUser() user: User): HttpResponse {
    const res = await this.stateService.setVolume(data.volume, user)
    return { success: true, message: 'Volume updated.', data: res }
  }

  @Put('transfer')
  async httpTransfer(@Body() data: TransferDto, @AuthUser() user: User): HttpResponse {
    const res = await this.stateService.transfer(data, user)
    return { success: true, message: 'Playback transferred.', data: res }
  }

  @Post('queue')
  async httpAddToQueue(@Body() data: QueueDto, @AuthUser() user: User): HttpResponse {
    const res = await this.stateService.addToQueue(data.trackId, user)
    return { success: true, message: 'Track added to queue.', data: res }
  }

  @Delete('queue')
  async httpClearQueue(@AuthUser() user: User): HttpResponse {
    const res = await this.stateService.clearQueue(user)
    return { success: true, message: 'Queue cleared.', data: res }
  }

  @Get('devices')
  async httpGetDevices(@AuthUser() user: User): HttpResponse {
    const devices = await this.stateService.getDevices(user)
    return { success: true, message: 'Devices fetched successfully.', data: { devices } }
  }
}
