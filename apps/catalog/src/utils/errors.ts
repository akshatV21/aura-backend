import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common'

export class ArtistNotFoundError extends NotFoundException {
  constructor() {
    super({
      success: false,
      error: 'ArtistNotFound',
      message: 'Unable to find artist.',
    })
  }
}

export class DuplicateArtistSlugError extends ConflictException {
  constructor() {
    super({
      success: false,
      error: 'DuplicateArtistSlug',
      message: 'An artist with this slug already exists.',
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

export class DuplicateAlbumSlugError extends ConflictException {
  constructor() {
    super({
      success: false,
      error: 'DuplicateAlbumSlug',
      message: 'An album with this slug already exists for this artist.',
    })
  }
}

export class AlbumNotPublishableError extends BadRequestException {
  constructor(message: string) {
    super({
      success: false,
      error: 'AlbumNotPublishable',
      message,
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

export class DuplicateTrackPositionError extends ConflictException {
  constructor() {
    super({
      success: false,
      error: 'DuplicateTrackPosition',
      message: 'A track already exists at this disc and track number.',
    })
  }
}

export class GenreNotFoundError extends NotFoundException {
  constructor() {
    super({
      success: false,
      error: 'GenreNotFound',
      message: 'Unable to find genre.',
    })
  }
}

export class DuplicateGenreError extends ConflictException {
  constructor() {
    super({
      success: false,
      error: 'DuplicateGenre',
      message: 'A genre with this name or slug already exists.',
    })
  }
}

export class InvalidReferenceError extends BadRequestException {
  constructor(message: string) {
    super({
      success: false,
      error: 'InvalidReference',
      message,
    })
  }
}

export class ForbiddenCatalogActionError extends ForbiddenException {
  constructor() {
    super({
      success: false,
      error: 'ForbiddenCatalogAction',
      message: 'You do not have permission to modify this catalog item.',
    })
  }
}
