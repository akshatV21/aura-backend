import { Controller, Get, Query } from '@nestjs/common'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { SearchQueryDto } from './dtos/search-query.dto'
import { SearchService } from './search.service'

@Controller('search')
@Auth()
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  async httpSearch(@Query() query: SearchQueryDto, @AuthUser() user: User): HttpResponse {
    const results = await this.searchService.search(query, user)
    return { success: true, message: 'Search completed successfully.', data: results }
  }
}
