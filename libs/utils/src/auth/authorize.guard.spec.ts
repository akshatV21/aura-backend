import { ExecutionContext } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Reflector } from '@nestjs/core'
import { sign } from 'jsonwebtoken'
import { Role } from 'generated/prisma/enums'
import { Authorize } from './authorize.guard'
import { InsufficientRoleError, InvalidTokenError, NoAuthHeaderError, TokenExpiredError } from './errors'

const SECRET = 'super-secret-test-key-at-least-32-characters'

function createMockContext(authHeader?: string): { context: ExecutionContext; request: Record<string, any> } {
  const request: Record<string, any> = {
    headers: authHeader ? { authorization: authHeader } : {},
  }

  const context = {
    getHandler: () => (() => undefined) as any,
    getClass: () => class TestController {} as any,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext

  return { context, request }
}

describe('Authorize guard', () => {
  let reflector: jest.Mocked<Reflector>
  let config: jest.Mocked<ConfigService>
  let guard: Authorize

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() } as unknown as jest.Mocked<Reflector>
    config = { getOrThrow: jest.fn().mockReturnValue(SECRET) } as unknown as jest.Mocked<ConfigService>
    guard = new Authorize(reflector, config)
  })

  it('allows routes marked with @Auth({ isOpen: true })', () => {
    reflector.getAllAndOverride.mockReturnValue({ isOpen: true })
    const { context } = createMockContext()

    expect(guard.canActivate(context)).toBe(true)
  })

  it('treats routes without @Auth() decorator as protected instead of throwing', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined)
    const { context } = createMockContext()

    expect(() => guard.canActivate(context)).toThrow(NoAuthHeaderError)
  })

  it('throws InvalidTokenError when Authorization header is not Bearer', () => {
    reflector.getAllAndOverride.mockReturnValue({ isOpen: false })
    const { context } = createMockContext('Basic abc123')

    expect(() => guard.canActivate(context)).toThrow(InvalidTokenError)
  })

  it('throws TokenExpiredError for expired tokens', () => {
    reflector.getAllAndOverride.mockReturnValue({ isOpen: false })
    const expired = sign({ id: 'user_1', role: Role.user }, SECRET, { expiresIn: -10 })
    const { context } = createMockContext(`Bearer ${expired}`)

    expect(() => guard.canActivate(context)).toThrow(TokenExpiredError)
  })

  it('attaches { id, role } to request.user for valid tokens', () => {
    reflector.getAllAndOverride.mockReturnValue({ isOpen: false })
    const token = sign({ id: 'user_1', role: Role.uploader }, SECRET, { expiresIn: '15m' })
    const { context, request } = createMockContext(`Bearer ${token}`)

    expect(guard.canActivate(context)).toBe(true)
    expect(request.user).toEqual({ id: 'user_1', role: Role.uploader })
  })

  it('allows access when user role matches allowed roles', () => {
    reflector.getAllAndOverride.mockReturnValue({ isOpen: false, roles: [Role.admin, Role.uploader] })
    const token = sign({ id: 'user_2', role: Role.uploader }, SECRET, { expiresIn: '15m' })
    const { context } = createMockContext(`Bearer ${token}`)

    expect(guard.canActivate(context)).toBe(true)
  })

  it('throws InsufficientRoleError when user role is not permitted', () => {
    reflector.getAllAndOverride.mockReturnValue({ isOpen: false, roles: [Role.admin] })
    const token = sign({ id: 'user_3', role: Role.user }, SECRET, { expiresIn: '15m' })
    const { context } = createMockContext(`Bearer ${token}`)

    expect(() => guard.canActivate(context)).toThrow(InsufficientRoleError)
  })
})
