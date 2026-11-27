import { BadRequestException, NotFoundException } from '@nestjs/common'

export class TrackNotStreamableError extends NotFoundException {
  constructor() {
    super({
      success: false,
      error: 'TrackNotStreamable',
      message: 'Track was not found or is not ready for playback.',
    })
  }
}

export class InvalidQualityError extends BadRequestException {
  constructor(quality: string) {
    super({
      success: false,
      error: 'InvalidQuality',
      message: `Requested stream quality '${quality}' is not valid.`,
    })
  }
}

export class NoActiveTrackError extends BadRequestException {
  constructor() {
    super({
      success: false,
      error: 'NoActiveTrack',
      message: 'There is no active track in the player state.',
    })
  }
}

export class InvalidPlayEventError extends BadRequestException {
  constructor(message = 'Play event payload is outside valid bounds.') {
    super({
      success: false,
      error: 'InvalidPlayEvent',
      message,
    })
  }
}
