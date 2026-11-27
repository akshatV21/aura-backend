import { Body, Controller, Delete, Get, Patch, Post, Put, Query } from '@nestjs/common'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { AddPlaylistTracksDto } from './dtos/add-tracks.dto'
import { CreatePlaylistDto } from './dtos/create-playlist.dto'
import { PlaylistCollaboratorQueryDto } from './dtos/playlist-collaborator-query.dto'
import { PlaylistEntryQueryDto } from './dtos/playlist-entry-query.dto'
import { PlaylistIdQueryDto } from './dtos/playlist-id-query.dto'
import { ReorderTrackDto } from './dtos/reorder-track.dto'
import { UpdatePlaylistDto } from './dtos/update-playlist.dto'
import { PlaylistsService } from './playlists.service'

@Controller('playlists')
@Auth()
export class PlaylistsController {
  constructor(private readonly playlistsService: PlaylistsService) {}

  @Post()
  async httpCreatePlaylist(@Body() data: CreatePlaylistDto, @AuthUser() user: User): HttpResponse {
    const playlist = await this.playlistsService.create(data, user)
    return { success: true, message: 'Playlist created successfully.', data: { playlist } }
  }

  @Get()
  async httpGetPlaylist(@Query() query: PlaylistIdQueryDto, @AuthUser() user: User): HttpResponse {
    const playlist = await this.playlistsService.byId(query.playlistId, user)
    return { success: true, message: 'Playlist fetched successfully.', data: { playlist } }
  }

  @Patch()
  async httpUpdatePlaylist(
    @Query() query: PlaylistIdQueryDto,
    @Body() data: UpdatePlaylistDto,
    @AuthUser() user: User,
  ): HttpResponse {
    const playlist = await this.playlistsService.update(query.playlistId, data, user)
    return { success: true, message: 'Playlist updated successfully.', data: { playlist } }
  }

  @Delete()
  async httpDeletePlaylist(@Query() query: PlaylistIdQueryDto, @AuthUser() user: User): HttpResponse {
    await this.playlistsService.delete(query.playlistId, user)
    return { success: true, message: 'Playlist deleted successfully.' }
  }

  @Post('tracks')
  async httpAddTracks(
    @Query() query: PlaylistIdQueryDto,
    @Body() data: AddPlaylistTracksDto,
    @AuthUser() user: User,
  ): HttpResponse {
    const res = await this.playlistsService.addTracks(query.playlistId, data, user)
    return { success: true, message: 'Tracks added to playlist successfully.', data: res }
  }

  @Delete('tracks')
  async httpRemoveTrack(@Query() query: PlaylistEntryQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.playlistsService.removeTrack(query.playlistId, query.entryId, user)
    return { success: true, message: 'Track removed from playlist successfully.', data: res }
  }

  @Patch('tracks/position')
  async httpReorderTrack(
    @Query() query: PlaylistEntryQueryDto,
    @Body() data: ReorderTrackDto,
    @AuthUser() user: User,
  ): HttpResponse {
    const entry = await this.playlistsService.reorderTrack(query.playlistId, query.entryId, data, user)
    return { success: true, message: 'Playlist track reordered successfully.', data: { entry } }
  }

  @Put('collaborators')
  async httpAddCollaborator(@Query() query: PlaylistCollaboratorQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.playlistsService.addCollaborator(query.playlistId, query.userId, user)
    return { success: true, message: 'Collaborator added successfully.', data: res }
  }

  @Delete('collaborators')
  async httpRemoveCollaborator(@Query() query: PlaylistCollaboratorQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.playlistsService.removeCollaborator(query.playlistId, query.userId, user)
    return { success: true, message: 'Collaborator removed successfully.', data: res }
  }

  @Put('follow')
  async httpFollowPlaylist(@Query() query: PlaylistIdQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.playlistsService.follow(query.playlistId, user)
    return { success: true, message: 'Playlist followed successfully.', data: res }
  }

  @Delete('follow')
  async httpUnfollowPlaylist(@Query() query: PlaylistIdQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.playlistsService.unfollow(query.playlistId, user)
    return { success: true, message: 'Playlist unfollowed successfully.', data: res }
  }
}
