import { BadRequestException } from '@nestjs/common'

export class InvalidCursorError extends BadRequestException {
  constructor() {
    super({
      success: false,
      error: 'InvalidCursor',
      message: 'Provided pagination cursor is invalid.',
    })
  }
}
