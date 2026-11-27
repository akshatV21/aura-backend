import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post, Query } from '@nestjs/common'
import { Auth, AuthUser, CursorPaginationDto, HttpResponse, User } from '@app/utils'
import { Role } from 'generated/prisma/enums'
import { CreateTrackDto } from '../tracks/dtos/create-track.dto'
import { TracksService } from '../tracks/tracks.service'
import { AlbumsService } from './albums.service'
import { AlbumIdQueryDto } from './dtos/album-id-query.dto'
import { CreateAlbumDto } from './dtos/create-album.dto'
import { UpdateAlbumDto } from './dtos/update-album.dto'

@Controller('albums')
export class AlbumsController {
  constructor(
    private readonly albumsService: AlbumsService,
    private readonly tracksService: TracksService,
  ) {}

  @Get('drafts')
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpListDrafts(@Query() query: CursorPaginationDto, @AuthUser() user: User): HttpResponse {
    const res = await this.albumsService.listDrafts(query, user)
    return { success: true, message: 'Draft albums fetched successfully.', data: res }
  }

  @Post()
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpCreateAlbum(@Body() data: CreateAlbumDto, @AuthUser() user: User): HttpResponse {
    const album = await this.albumsService.create(data, user)
    return { success: true, message: 'Album created successfully.', data: { album } }
  }

  @Get()
  @Auth()
  async httpGetAlbum(@Query() query: AlbumIdQueryDto, @AuthUser() user: User): HttpResponse {
    const album = await this.albumsService.byId(query.albumId, user)
    return { success: true, message: 'Album fetched successfully.', data: { album } }
  }

  @Patch()
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpUpdateAlbum(
    @Query() query: AlbumIdQueryDto,
    @Body() data: UpdateAlbumDto,
    @AuthUser() user: User,
  ): HttpResponse {
    const album = await this.albumsService.update(query.albumId, data, user)
    return { success: true, message: 'Album updated successfully.', data: { album } }
  }

  @Delete()
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpDeleteAlbum(@Query() query: AlbumIdQueryDto, @AuthUser() user: User): HttpResponse {
    await this.albumsService.delete(query.albumId, user)
    return { success: true, message: 'Album deleted successfully.' }
  }

  @Post('publish')
  @HttpCode(HttpStatus.OK)
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpPublishAlbum(@Query() query: AlbumIdQueryDto, @AuthUser() user: User): HttpResponse {
    const album = await this.albumsService.publish(query.albumId, user)
    return { success: true, message: 'Album published successfully.', data: { album } }
  }

  @Post('unpublish')
  @HttpCode(HttpStatus.OK)
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpUnpublishAlbum(@Query() query: AlbumIdQueryDto, @AuthUser() user: User): HttpResponse {
    const album = await this.albumsService.unpublish(query.albumId, user)
    return { success: true, message: 'Album unpublished successfully.', data: { album } }
  }

  @Post('tracks')
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpAddTrack(
    @Query() query: AlbumIdQueryDto,
    @Body() data: CreateTrackDto,
    @AuthUser() user: User,
  ): HttpResponse {
    const track = await this.tracksService.create(query.albumId, data, user)
    return { success: true, message: 'Track added to album successfully.', data: { track } }
  }
}
