import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { DatabaseService, isUniqueViolation } from '@app/database'
import { User } from '@app/utils'
import { compare, hash } from 'bcrypt'
import { SignOptions, sign } from 'jsonwebtoken'
import { randomUUID } from 'node:crypto'
import { Role } from 'generated/prisma/enums'
import { LoginDto } from './dtos/login.dto'
import { LogoutDto } from './dtos/logout.dto'
import { RegisterDto } from './dtos/register.dto'
import {
  DuplicateUsernameError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
  RefreshTokenExpiredError,
  RefreshTokenReusedError,
  SessionNotFoundError,
} from './utils/errors'
import { RequestMeta, computeRefreshExpiry, generateRefreshToken, hashRefreshToken } from './utils/tokens'

const BCRYPT_ROUNDS = 12

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly db: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  async register(data: RegisterDto) {
    const hashedPassword = await hash(data.password, BCRYPT_ROUNDS)

    try {
      return await this.db.user.create({
        data: {
          username: data.username,
          password: hashedPassword,
          displayName: data.displayName || data.username,
          role: Role.user,
        },
        select: {
          id: true,
          username: true,
          displayName: true,
          role: true,
          createdAt: true,
        },
      })
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateUsernameError()
      throw err
    }
  }

  async login(data: LoginDto, meta: RequestMeta) {
    const registered = await this.db.user.findUnique({
      where: { username: data.username },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatar: true,
        role: true,
        password: true,
      },
    })

    if (!registered) throw new InvalidCredentialsError()

    const valid = await compare(data.password, registered.password)
    if (!valid) throw new InvalidCredentialsError()

    const refreshToken = generateRefreshToken()
    const tokenHash = hashRefreshToken(refreshToken)
    const ttlDays = this.config.get<number>('REFRESH_TOKEN_TTL_DAYS') ?? 30

    await this.db.session.create({
      data: {
        userId: registered.id,
        family: randomUUID(),
        tokenHash,
        userAgent: meta.userAgent,
        ip: meta.ip,
        expiresAt: computeRefreshExpiry(ttlDays),
      },
    })

    const accessToken = this.signAccessToken(registered.id, registered.role)

    return {
      user: {
        id: registered.id,
        username: registered.username,
        displayName: registered.displayName,
        avatar: registered.avatar,
        role: registered.role,
      },
      accessToken,
      refreshToken,
    }
  }

  async refresh(refreshToken: string, meta: RequestMeta) {
    const tokenHash = hashRefreshToken(refreshToken)
    const session = await this.db.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatar: true,
            role: true,
          },
        },
      },
    })

    if (!session) throw new InvalidRefreshTokenError()

    const now = new Date()

    if (session.revokedAt !== null) {
      await this.db.session.updateMany({
        where: { family: session.family, revokedAt: null },
        data: { revokedAt: now },
      })
      this.logger.warn(`Refresh token reuse detected for user ${session.userId} (family: ${session.family})`)
      throw new RefreshTokenReusedError()
    }

    if (session.expiresAt <= now) {
      await this.db.session.update({
        where: { id: session.id },
        data: { revokedAt: now },
      })
      throw new RefreshTokenExpiredError()
    }

    const ttlDays = this.config.get<number>('REFRESH_TOKEN_TTL_DAYS') ?? 30
    const newRefreshToken = generateRefreshToken()
    const newHash = hashRefreshToken(newRefreshToken)

    await this.db.$transaction(async tx => {
      const revoked = await tx.session.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now, lastUsedAt: now },
      })

      if (revoked.count === 0) {
        await tx.session.updateMany({
          where: { family: session.family, revokedAt: null },
          data: { revokedAt: now },
        })
        this.logger.warn(
          `Concurrent refresh token race detected for user ${session.userId} (family: ${session.family})`,
        )
        throw new RefreshTokenReusedError()
      }

      await tx.session.create({
        data: {
          userId: session.userId,
          family: session.family,
          tokenHash: newHash,
          userAgent: meta.userAgent ?? session.userAgent,
          ip: meta.ip ?? session.ip,
          expiresAt: computeRefreshExpiry(ttlDays),
        },
      })
    })

    const accessToken = this.signAccessToken(session.user.id, session.user.role)

    return {
      user: session.user,
      accessToken,
      refreshToken: newRefreshToken,
    }
  }

  async logout(user: User, data: LogoutDto) {
    const now = new Date()

    if (data.all) {
      await this.db.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      })
      return
    }

    if (data.refreshToken) {
      const tokenHash = hashRefreshToken(data.refreshToken)
      await this.db.session.updateMany({
        where: { tokenHash, userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      })
    }
  }

  async listSessions(user: User) {
    return this.db.session.findMany({
      where: {
        userId: user.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastUsedAt: 'desc' },
      select: {
        id: true,
        userAgent: true,
        ip: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
      },
    })
  }

  async revokeSession(sessionId: string, user: User) {
    const res = await this.db.session.updateMany({
      where: { id: sessionId, userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })

    if (res.count === 0) throw new SessionNotFoundError()
  }

  async revokeAllSessions(user: User) {
    const res = await this.db.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })

    return { revokedCount: res.count }
  }

  private signAccessToken(id: string, role: Role): string {
    const key = this.config.getOrThrow<string>('AUTH_KEY')
    const expiresIn = (this.config.get<string>('ACCESS_TOKEN_TTL') ?? '15m') as SignOptions['expiresIn']
    return sign({ id, role }, key, { expiresIn })
  }
}
