import { InternalServerErrorException } from '@nestjs/common'

export class StorageError extends InternalServerErrorException {
  constructor(message: string) {
    super({
      success: false,
      error: 'StorageError',
      message,
    })
  }
}
