import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common'

export class UnsupportedMediaExtensionError extends BadRequestException {
  constructor(ext: string) {
    super({
      success: false,
      error: 'UnsupportedMediaExtension',
      message: `File extension '${ext}' is not supported for this upload type.`,
    })
  }
}

export class InvalidUploadPathError extends BadRequestException {
  constructor() {
    super({
      success: false,
      error: 'InvalidUploadPath',
      message: 'Upload path does not match the expected target.',
    })
  }
}

export class MediaTargetNotFoundError extends NotFoundException {
  constructor(message = 'Media target was not found.') {
    super({
      success: false,
      error: 'MediaTargetNotFound',
      message,
    })
  }
}

export class ForbiddenMediaActionError extends ForbiddenException {
  constructor() {
    super({
      success: false,
      error: 'ForbiddenMediaAction',
      message: 'You do not have permission to upload media for this resource.',
    })
  }
}

export class TrackAlreadyProcessingError extends ConflictException {
  constructor() {
    super({
      success: false,
      error: 'TrackAlreadyProcessing',
      message: 'Track audio is already being processed.',
    })
  }
}
