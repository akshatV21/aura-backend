import { ExecutionContext, createParamDecorator } from '@nestjs/common'
import { User } from '../types'

export const AuthUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): User => {
  const request = ctx.switchToHttp().getRequest()
  return request.user
})
