import { Body, Controller, Delete, Get, Patch, Post, Query } from '@nestjs/common'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { Role } from 'generated/prisma/enums'
import { ArtistsService } from './artists.service'
import { GetArtistAlbumsQueryDto } from './dtos/artist-albums.dto'
import { ArtistIdQueryDto } from './dtos/artist-id-query.dto'
import { ArtistSlugQueryDto } from './dtos/artist-slug-query.dto'
import { CreateArtistDto } from './dtos/create-artist.dto'
import { ListArtistsQueryDto } from './dtos/list-artists.dto'
import { UpdateArtistDto } from './dtos/update-artist.dto'

@Controller('artists')
export class ArtistsController {
  constructor(private readonly artistsService: ArtistsService) {}

  @Get()
  @Auth()
  async httpListArtists(@Query() query: ListArtistsQueryDto): HttpResponse {
    const res = await this.artistsService.list(query)
    return { success: true, message: 'Artists fetched successfully.', data: res }
  }

  @Post()
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpCreateArtist(@Body() data: CreateArtistDto, @AuthUser() user: User): HttpResponse {
    const artist = await this.artistsService.create(data, user)
    return { success: true, message: 'Artist created successfully.', data: { artist } }
  }

  @Get('top-tracks')
  @Auth()
  async httpGetTopTracks(@Query() query: ArtistIdQueryDto, @AuthUser() user: User): HttpResponse {
    const tracks = await this.artistsService.topTracks(query.artistId, user)
    return { success: true, message: 'Top tracks fetched successfully.', data: { tracks } }
  }

  @Get('albums')
  @Auth()
  async httpGetArtistAlbums(@Query() query: GetArtistAlbumsQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.artistsService.albums(query.artistId, query, user)
    return { success: true, message: 'Artist albums fetched successfully.', data: res }
  }

  @Get('detail')
  @Auth()
  async httpGetArtist(@Query() query: ArtistSlugQueryDto, @AuthUser() user: User): HttpResponse {
    const artist = await this.artistsService.bySlug(query.slug, user)
    return { success: true, message: 'Artist fetched successfully.', data: { artist } }
  }

  @Patch()
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpUpdateArtist(
    @Query() query: ArtistIdQueryDto,
    @Body() data: UpdateArtistDto,
    @AuthUser() user: User,
  ): HttpResponse {
    const artist = await this.artistsService.update(query.artistId, data, user)
    return { success: true, message: 'Artist updated successfully.', data: { artist } }
  }

  @Delete()
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpDeleteArtist(@Query() query: ArtistIdQueryDto, @AuthUser() user: User): HttpResponse {
    await this.artistsService.delete(query.artistId, user)
    return { success: true, message: 'Artist deleted successfully.' }
  }
}
