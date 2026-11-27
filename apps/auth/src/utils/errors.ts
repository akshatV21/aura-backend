import { BadRequestException, ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common'

export class DuplicateUsernameError extends ConflictException {
  constructor() {
    super({
      success: false,
      error: 'DuplicateUsername',
      message: 'This username is already in use.',
    })
  }
}

export class InvalidCredentialsError extends UnauthorizedException {
  constructor() {
    super({
      success: false,
      error: 'InvalidCredentials',
      message: 'Invalid username or password.',
    })
  }
}

export class InvalidRefreshTokenError extends UnauthorizedException {
  constructor() {
    super({
      success: false,
      error: 'InvalidRefreshToken',
      message: 'Provided refresh token is invalid.',
    })
  }
}

export class RefreshTokenExpiredError extends UnauthorizedException {
  constructor() {
    super({
      success: false,
      error: 'RefreshTokenExpired',
      message: 'Refresh token has expired.',
    })
  }
}

export class RefreshTokenReusedError extends UnauthorizedException {
  constructor() {
    super({
      success: false,
      error: 'RefreshTokenReused',
      message: 'Refresh token reuse detected. Please log in again.',
    })
  }
}

export class SessionNotFoundError extends NotFoundException {
  constructor() {
    super({
      success: false,
      error: 'SessionNotFound',
      message: 'Active session was not found.',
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

export class FollowOwnError extends BadRequestException {
  constructor() {
    super({
      success: false,
      error: 'CannotFollowOwn',
      message: 'You cannot follow your own profile.',
    })
  }
}

export class InvalidCurrentPasswordError extends UnauthorizedException {
  constructor() {
    super({
      success: false,
      error: 'InvalidCurrentPassword',
      message: 'Current password is incorrect.',
    })
  }
}

export class CannotChangeOwnRoleError extends BadRequestException {
  constructor() {
    super({
      success: false,
      error: 'CannotChangeOwnRole',
      message: 'You cannot change your own role.',
    })
  }
}
