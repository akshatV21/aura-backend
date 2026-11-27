import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common'

export class PlaylistNotFoundError extends NotFoundException {
  constructor() {
    super({
      success: false,
      error: 'PlaylistNotFound',
      message: 'Unable to find playlist.',
    })
  }
}

export class PlaylistTrackNotFoundError extends NotFoundException {
  constructor() {
    super({
      success: false,
      error: 'PlaylistTrackNotFound',
      message: 'Unable to find playlist track entry.',
    })
  }
}

export class ForbiddenPlaylistActionError extends ForbiddenException {
  constructor() {
    super({
      success: false,
      error: 'ForbiddenPlaylistAction',
      message: 'You do not have permission to modify this playlist.',
    })
  }
}

export class InvalidReorderError extends BadRequestException {
  constructor(message = 'Invalid playlist track reorder request.') {
    super({
      success: false,
      error: 'InvalidReorder',
      message,
    })
  }
}

export class CannotFollowOwnPlaylistError extends BadRequestException {
  constructor() {
    super({
      success: false,
      error: 'CannotFollowOwnPlaylist',
      message: 'You cannot follow your own playlist.',
    })
  }
}

export class CannotAddOwnerAsCollaboratorError extends BadRequestException {
  constructor() {
    super({
      success: false,
      error: 'CannotAddOwnerAsCollaborator',
      message: 'Playlist owner is already able to edit this playlist.',
    })
  }
}

export class TrackNotFoundError extends NotFoundException {
  constructor() {
    super({
      success: false,
      error: 'TrackNotFound',
      message: 'Unable to find track.',
    })
  }
}

export class AlbumNotFoundError extends NotFoundException {
  constructor() {
    super({
      success: false,
      error: 'AlbumNotFound',
      message: 'Unable to find album.',
    })
  }
}

export class ArtistNotFoundError extends NotFoundException {
  constructor() {
    super({
      success: false,
      error: 'ArtistNotFound',
      message: 'Unable to find artist.',
    })
  }
}

export class UserNotFoundError extends NotFoundException {
  constructor() {
    super({
      success: false,
      error: 'UserNotFound',
      message: 'Unable to find user.',
    })
  }
}
