import { Controller, Get, Query } from '@nestjs/common'
import { Auth, HttpResponse } from '@app/utils'
import { ChartsService } from './charts.service'
import { TrendingQueryDto } from './dtos/trending-query.dto'

@Controller('charts')
@Auth()
export class ChartsController {
  constructor(private readonly chartsService: ChartsService) {}

  @Get('trending')
  async httpGetTrending(@Query() query: TrendingQueryDto): HttpResponse {
    const tracks = await this.chartsService.trending(query)
    return { success: true, message: 'Trending chart fetched successfully.', data: { tracks } }
  }
}
