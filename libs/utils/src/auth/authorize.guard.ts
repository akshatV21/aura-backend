import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Reflector } from '@nestjs/core'
import { verify } from 'jsonwebtoken'
import { AUTH_OPTIONS_KEY } from '../constants'
import { AuthOptions, User } from '../types'
import { InsufficientRoleError, InvalidTokenError, NoAuthHeaderError, TokenExpiredError } from './errors'

@Injectable()
export class Authorize implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<AuthOptions | undefined>(AUTH_OPTIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ])

    if (options?.isOpen) return true

    const request = context.switchToHttp().getRequest()
    const authHeader: string | undefined = request.headers?.authorization
    if (!authHeader) throw new NoAuthHeaderError()

    const [scheme, token] = authHeader.split(' ')
    if (scheme !== 'Bearer' || !token) throw new InvalidTokenError()

    const user = Authorize.validateToken(token, this.config.getOrThrow<string>('AUTH_KEY'))

    if (options?.roles && options.roles.length > 0 && !options.roles.includes(user.role)) {
      throw new InsufficientRoleError()
    }

    request.user = user
    return true
  }

  static validateToken(token: string, secret: string): User {
    try {
      const payload = verify(token, secret)
      if (typeof payload !== 'object' || payload === null || typeof payload.id !== 'string' || !payload.role) {
        throw new InvalidTokenError()
      }
      return { id: payload.id, role: payload.role }
    } catch (err) {
      if (err instanceof InvalidTokenError) throw err
      if (err instanceof Error && err.name === 'TokenExpiredError') throw new TokenExpiredError()
      throw new InvalidTokenError()
    }
  }
}
