import { Controller, Get, Query } from '@nestjs/common'
import { Auth, HttpResponse } from '@app/utils'
import { BrowseService } from './browse.service'
import { BrowseGenreQueryDto } from './dtos/browse-genre-query.dto'
import { NewReleasesQueryDto } from './dtos/new-releases.dto'

@Controller('browse')
export class BrowseController {
  constructor(private readonly browseService: BrowseService) {}

  @Get('new-releases')
  @Auth()
  async httpGetNewReleases(@Query() query: NewReleasesQueryDto): HttpResponse {
    const res = await this.browseService.newReleases(query)
    return { success: true, message: 'New releases fetched successfully.', data: res }
  }

  @Get('genres')
  @Auth()
  async httpGetGenreAlbums(@Query() query: BrowseGenreQueryDto): HttpResponse {
    const res = await this.browseService.byGenre(query.slug, query)
    return { success: true, message: 'Genre albums fetched successfully.', data: res }
  }
}
