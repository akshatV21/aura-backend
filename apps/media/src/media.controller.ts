import { Body, Controller, HttpCode, HttpStatus, Post, Query } from '@nestjs/common'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { Role } from 'generated/prisma/enums'
import { CatalogImageUploadedDto } from './dtos/catalog-image-uploaded.dto'
import { ImageExtDto } from './dtos/image-ext.dto'
import { PlaylistIdQueryDto } from './dtos/playlist-id-query.dto'
import { TrackIdQueryDto } from './dtos/track-id-query.dto'
import { CreateUploadUrlDto } from './dtos/upload-url.dto'
import { UploadedFileDto } from './dtos/uploaded-file.dto'
import { MediaService } from './media.service'

@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post('upload-url')
  @HttpCode(HttpStatus.OK)
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpCreateUploadUrl(@Body() data: CreateUploadUrlDto, @AuthUser() user: User): HttpResponse {
    const upload = await this.mediaService.createCatalogUploadUrl(data, user)
    return { success: true, message: 'Signed upload URL created successfully.', data: { upload } }
  }

  @Post('tracks/uploaded')
  @HttpCode(HttpStatus.ACCEPTED)
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpTrackUploaded(
    @Query() query: TrackIdQueryDto,
    @Body() data: UploadedFileDto,
    @AuthUser() user: User,
  ): HttpResponse {
    await this.mediaService.trackUploaded(query.trackId, data.path, user)
    return { success: true, message: 'Track audio processing started.' }
  }

  @Post('images/uploaded')
  @HttpCode(HttpStatus.ACCEPTED)
  @Auth({ roles: [Role.admin, Role.uploader] })
  async httpCatalogImageUploaded(@Body() data: CatalogImageUploadedDto, @AuthUser() user: User): HttpResponse {
    await this.mediaService.catalogImageUploaded(data, user)
    return { success: true, message: 'Image processing started.' }
  }

  @Post('avatar/upload-url')
  @HttpCode(HttpStatus.OK)
  @Auth()
  async httpAvatarUploadUrl(@Body() data: ImageExtDto, @AuthUser() user: User): HttpResponse {
    const upload = await this.mediaService.createAvatarUploadUrl(data.ext, user)
    return { success: true, message: 'Avatar upload URL created successfully.', data: { upload } }
  }

  @Post('avatar/uploaded')
  @HttpCode(HttpStatus.ACCEPTED)
  @Auth()
  async httpAvatarUploaded(@Body() data: UploadedFileDto, @AuthUser() user: User): HttpResponse {
    await this.mediaService.avatarUploaded(data.path, user)
    return { success: true, message: 'Avatar processing started.' }
  }

  @Post('playlists/cover/upload-url')
  @HttpCode(HttpStatus.OK)
  @Auth()
  async httpPlaylistCoverUploadUrl(
    @Query() query: PlaylistIdQueryDto,
    @Body() data: ImageExtDto,
    @AuthUser() user: User,
  ): HttpResponse {
    const upload = await this.mediaService.createPlaylistCoverUploadUrl(query.playlistId, data.ext, user)
    return { success: true, message: 'Playlist cover upload URL created successfully.', data: { upload } }
  }

  @Post('playlists/cover/uploaded')
  @HttpCode(HttpStatus.ACCEPTED)
  @Auth()
  async httpPlaylistCoverUploaded(
    @Query() query: PlaylistIdQueryDto,
    @Body() data: UploadedFileDto,
    @AuthUser() user: User,
  ): HttpResponse {
    await this.mediaService.playlistCoverUploaded(query.playlistId, data.path, user)
    return { success: true, message: 'Playlist cover processing started.' }
  }
}
