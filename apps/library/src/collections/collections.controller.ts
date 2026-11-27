import { Controller, Delete, Get, Put, Query } from '@nestjs/common'
import { Auth, AuthUser, CursorPaginationDto, HttpResponse, User } from '@app/utils'
import { CollectionsService } from './collections.service'
import { LibraryAlbumQueryDto } from './dtos/library-album-query.dto'
import { LibraryArtistQueryDto } from './dtos/library-artist-query.dto'
import { LibraryTrackQueryDto } from './dtos/library-track-query.dto'

@Controller('library')
@Auth()
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  @Get()
  async httpGetSidebar(@AuthUser() user: User): HttpResponse {
    const res = await this.collectionsService.sidebar(user)
    return { success: true, message: 'Library fetched successfully.', data: res }
  }

  @Get('tracks')
  async httpGetLikedTracks(@Query() query: CursorPaginationDto, @AuthUser() user: User): HttpResponse {
    const res = await this.collectionsService.likedTracks(query, user)
    return { success: true, message: 'Liked tracks fetched successfully.', data: res }
  }

  @Put('tracks')
  async httpLikeTrack(@Query() query: LibraryTrackQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.collectionsService.likeTrack(query.trackId, user)
    return { success: true, message: 'Track liked successfully.', data: res }
  }

  @Delete('tracks')
  async httpUnlikeTrack(@Query() query: LibraryTrackQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.collectionsService.unlikeTrack(query.trackId, user)
    return { success: true, message: 'Track unliked successfully.', data: res }
  }

  @Get('albums')
  async httpGetSavedAlbums(@Query() query: CursorPaginationDto, @AuthUser() user: User): HttpResponse {
    const res = await this.collectionsService.savedAlbums(query, user)
    return { success: true, message: 'Saved albums fetched successfully.', data: res }
  }

  @Put('albums')
  async httpSaveAlbum(@Query() query: LibraryAlbumQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.collectionsService.saveAlbum(query.albumId, user)
    return { success: true, message: 'Album saved successfully.', data: res }
  }

  @Delete('albums')
  async httpUnsaveAlbum(@Query() query: LibraryAlbumQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.collectionsService.unsaveAlbum(query.albumId, user)
    return { success: true, message: 'Album unsaved successfully.', data: res }
  }

  @Get('artists')
  async httpGetFollowedArtists(@Query() query: CursorPaginationDto, @AuthUser() user: User): HttpResponse {
    const res = await this.collectionsService.followedArtists(query, user)
    return { success: true, message: 'Followed artists fetched successfully.', data: res }
  }

  @Put('artists')
  async httpFollowArtist(@Query() query: LibraryArtistQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.collectionsService.followArtist(query.artistId, user)
    return { success: true, message: 'Artist followed successfully.', data: res }
  }

  @Delete('artists')
  async httpUnfollowArtist(@Query() query: LibraryArtistQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.collectionsService.unfollowArtist(query.artistId, user)
    return { success: true, message: 'Artist unfollowed successfully.', data: res }
  }
}
