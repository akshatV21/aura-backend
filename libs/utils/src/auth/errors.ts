import { ForbiddenException, UnauthorizedException } from '@nestjs/common'

export class NoAuthHeaderError extends UnauthorizedException {
  constructor() {
    super({
      success: false,
      error: 'NoAuthHeader',
      message: 'No authorization header was provided.',
    })
  }
}

export class TokenExpiredError extends UnauthorizedException {
  constructor() {
    super({
      success: false,
      error: 'TokenExpired',
      message: 'Token has expired.',
    })
  }
}

export class InvalidTokenError extends UnauthorizedException {
  constructor() {
    super({
      success: false,
      error: 'InvalidToken',
      message: 'Provided token is invalid.',
    })
  }
}

export class InsufficientRoleError extends ForbiddenException {
  constructor() {
    super({
      success: false,
      error: 'InsufficientRole',
      message: 'You do not have permission to perform this action.',
    })
  }
}
