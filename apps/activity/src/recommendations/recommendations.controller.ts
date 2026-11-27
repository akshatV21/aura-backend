import { Controller, Get, Query } from '@nestjs/common'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { RecommendationsQueryDto } from './dtos/recommendations-query.dto'
import { TrackRadioQueryDto } from './dtos/track-radio-query.dto'
import { RecommendationsService } from './recommendations.service'

@Controller('recommendations')
@Auth()
export class RecommendationsController {
  constructor(private readonly recommendationsService: RecommendationsService) {}

  @Get('daily-mix')
  async httpGetDailyMix(@Query() query: RecommendationsQueryDto, @AuthUser() user: User): HttpResponse {
    const mix = await this.recommendationsService.dailyMix(user, query.limit ?? 25)
    return { success: true, message: 'Daily mix generated successfully.', data: mix }
  }

  @Get('radio')
  async httpGetTrackRadio(@Query() query: TrackRadioQueryDto): HttpResponse {
    const radio = await this.recommendationsService.trackRadio(query.trackId, query.limit ?? 20)
    return { success: true, message: 'Track radio generated successfully.', data: radio }
  }
}
