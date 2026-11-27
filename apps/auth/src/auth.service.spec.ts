import { ConfigService } from '@nestjs/config'
import { DatabaseService } from '@app/database'
import { compare, hash } from 'bcrypt'
import { verify } from 'jsonwebtoken'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { Role } from 'generated/prisma/enums'
import { AuthService } from './auth.service'
import {
  DuplicateUsernameError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
  RefreshTokenExpiredError,
  RefreshTokenReusedError,
  SessionNotFoundError,
} from './utils/errors'
import { hashRefreshToken } from './utils/tokens'

const AUTH_KEY = 'super-secret-test-key-at-least-32-characters'

describe('AuthService', () => {
  let db: DeepMockProxy<DatabaseService>
  let config: jest.Mocked<ConfigService>
  let service: AuthService

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    config = {
      get: jest.fn((key: string) => {
        if (key === 'ACCESS_TOKEN_TTL') return '15m'
        if (key === 'REFRESH_TOKEN_TTL_DAYS') return 30
        return undefined
      }),
      getOrThrow: jest.fn((key: string) => {
        if (key === 'AUTH_KEY') return AUTH_KEY
        throw new Error(`Missing config ${key}`)
      }),
    } as unknown as jest.Mocked<ConfigService>

    service = new AuthService(db, config)
  })

  describe('register', () => {
    it('hashes password, defaults displayName, and forces Role.user', async () => {
      db.user.create.mockResolvedValue({
        id: 'user_1',
        username: 'alice',
        displayName: 'alice',
        role: Role.user,
        createdAt: new Date(),
      } as any)

      const res = await service.register({ username: 'alice', password: 'Password123' })

      expect(res.username).toBe('alice')
      expect(res.role).toBe(Role.user)

      const createCall = db.user.create.mock.calls[0][0]
      expect(createCall.data.displayName).toBe('alice')
      expect(createCall.data.role).toBe(Role.user)
      expect(createCall.data.password).not.toBe('Password123')
      await expect(compare('Password123', createCall.data.password)).resolves.toBe(true)
    })

    it('throws DuplicateUsernameError on Prisma P2002', async () => {
      db.user.create.mockRejectedValue({ code: 'P2002' })

      await expect(service.register({ username: 'alice', password: 'Password123' })).rejects.toThrow(
        DuplicateUsernameError,
      )
    })
  })

  describe('login', () => {
    it('throws InvalidCredentialsError when user does not exist', async () => {
      db.user.findUnique.mockResolvedValue(null)

      await expect(service.login({ username: 'alice', password: 'Password123' }, {})).rejects.toThrow(
        InvalidCredentialsError,
      )
    })

    it('throws InvalidCredentialsError when password is wrong', async () => {
      const hashed = await hash('CorrectPass1', 4)
      db.user.findUnique.mockResolvedValue({
        id: 'user_1',
        username: 'alice',
        displayName: 'Alice',
        avatar: null,
        role: Role.admin,
        password: hashed,
      } as any)

      await expect(service.login({ username: 'alice', password: 'WrongPass1' }, {})).rejects.toThrow(
        InvalidCredentialsError,
      )
    })

    it('creates hashed Session and returns signed accessToken + refreshToken', async () => {
      const hashed = await hash('Password123', 4)
      db.user.findUnique.mockResolvedValue({
        id: 'user_1',
        username: 'alice',
        displayName: 'Alice',
        avatar: null,
        role: Role.admin,
        password: hashed,
      } as any)
      db.session.create.mockResolvedValue({ id: 'sess_1' } as any)

      const res = await service.login(
        { username: 'alice', password: 'Password123' },
        { userAgent: 'vitest', ip: '127.0.0.1' },
      )

      expect(res.user).toEqual({
        id: 'user_1',
        username: 'alice',
        displayName: 'Alice',
        avatar: null,
        role: Role.admin,
      })
      expect(res.refreshToken).toBeTruthy()
      const decoded = verify(res.accessToken, AUTH_KEY) as { id: string; role: Role }
      expect(decoded.id).toBe('user_1')
      expect(decoded.role).toBe(Role.admin)

      const sessionData = db.session.create.mock.calls[0][0].data
      expect(sessionData.tokenHash).toBe(hashRefreshToken(res.refreshToken))
      expect(sessionData.tokenHash).not.toBe(res.refreshToken)
      expect(sessionData.userAgent).toBe('vitest')
    })
  })

  describe('refresh', () => {
    const baseUser = {
      id: 'user_1',
      username: 'alice',
      displayName: 'Alice',
      avatar: null,
      role: Role.user,
    }

    it('throws InvalidRefreshTokenError when token hash is unknown', async () => {
      db.session.findUnique.mockResolvedValue(null)

      await expect(service.refresh('unknown-token', {})).rejects.toThrow(InvalidRefreshTokenError)
    })

    it('revokes entire token family and throws RefreshTokenReusedError when token was already revoked', async () => {
      db.session.findUnique.mockResolvedValue({
        id: 'sess_1',
        userId: 'user_1',
        family: 'fam_1',
        tokenHash: hashRefreshToken('old-token'),
        revokedAt: new Date(Date.now() - 1000),
        expiresAt: new Date(Date.now() + 60_000),
        user: baseUser,
      } as any)

      await expect(service.refresh('old-token', {})).rejects.toThrow(RefreshTokenReusedError)

      expect(db.session.updateMany).toHaveBeenCalledWith({
        where: { family: 'fam_1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      })
    })

    it('revokes session and throws RefreshTokenExpiredError when token is expired', async () => {
      db.session.findUnique.mockResolvedValue({
        id: 'sess_1',
        userId: 'user_1',
        family: 'fam_1',
        tokenHash: hashRefreshToken('expired-token'),
        revokedAt: null,
        expiresAt: new Date(Date.now() - 1000),
        user: baseUser,
      } as any)

      await expect(service.refresh('expired-token', {})).rejects.toThrow(RefreshTokenExpiredError)

      expect(db.session.update).toHaveBeenCalledWith({
        where: { id: 'sess_1' },
        data: { revokedAt: expect.any(Date) },
      })
    })

    it('rotates refresh token cleanly inside transaction', async () => {
      db.session.findUnique.mockResolvedValue({
        id: 'sess_1',
        userId: 'user_1',
        family: 'fam_1',
        tokenHash: hashRefreshToken('valid-token'),
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        userAgent: 'Chrome',
        ip: '1.2.3.4',
        user: baseUser,
      } as any)

      const tx = mockDeep<DatabaseService>()
      tx.session.updateMany.mockResolvedValue({ count: 1 })
      tx.session.create.mockResolvedValue({ id: 'sess_2' } as any)
      db.$transaction.mockImplementation((cb: any) => cb(tx))

      const res = await service.refresh('valid-token', {})

      expect(res.refreshToken).toBeTruthy()
      expect(res.refreshToken).not.toBe('valid-token')
      expect(tx.session.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user_1',
          family: 'fam_1',
          tokenHash: hashRefreshToken(res.refreshToken),
        }),
      })
      const decoded = verify(res.accessToken, AUTH_KEY) as { id: string; role: Role }
      expect(decoded.id).toBe('user_1')
    })

    it('revokes entire family on concurrent refresh race (count === 0)', async () => {
      db.session.findUnique.mockResolvedValue({
        id: 'sess_1',
        userId: 'user_1',
        family: 'fam_1',
        tokenHash: hashRefreshToken('race-token'),
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: baseUser,
      } as any)

      const tx = mockDeep<DatabaseService>()
      tx.session.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 })
      db.$transaction.mockImplementation((cb: any) => cb(tx))

      await expect(service.refresh('race-token', {})).rejects.toThrow(RefreshTokenReusedError)

      expect(tx.session.updateMany).toHaveBeenNthCalledWith(2, {
        where: { family: 'fam_1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      })
    })
  })

  describe('logout & sessions', () => {
    it('logs out a single refresh token', async () => {
      await service.logout({ id: 'user_1', role: Role.user }, { refreshToken: 'my-token' })

      expect(db.session.updateMany).toHaveBeenCalledWith({
        where: {
          tokenHash: hashRefreshToken('my-token'),
          userId: 'user_1',
          revokedAt: null,
        },
        data: { revokedAt: expect.any(Date) },
      })
    })

    it('logs out all sessions when all=true', async () => {
      await service.logout({ id: 'user_1', role: Role.user }, { all: true })

      expect(db.session.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user_1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      })
    })

    it('throws SessionNotFoundError when revoking nonexistent session', async () => {
      db.session.updateMany.mockResolvedValue({ count: 0 })

      await expect(service.revokeSession('sess_missing', { id: 'user_1', role: Role.user })).rejects.toThrow(
        SessionNotFoundError,
      )
    })
  })
})
