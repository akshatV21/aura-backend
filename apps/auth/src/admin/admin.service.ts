import { Injectable } from '@nestjs/common'
import { DatabaseService, isNotFound } from '@app/database'
import { User } from '@app/utils'
import { Prisma, Role } from 'generated/prisma/client'
import { CannotChangeOwnRoleError, UserNotFoundError } from '../utils/errors'
import { ListUsersQueryDto } from './dtos/list-users.dto'

@Injectable()
export class AdminService {
  constructor(private readonly db: DatabaseService) {}

  async listUsers(query: ListUsersQueryDto) {
    const limit = query.limit ?? 20
    const q = query.q?.trim()

    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(q
        ? {
            OR: [
              { username: { contains: q, mode: 'insensitive' } },
              { displayName: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    }

    const users = await this.db.user.findMany({
      where,
      cursor: query.cursor ? { id: query.cursor } : undefined,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        username: true,
        displayName: true,
        avatar: true,
        role: true,
        createdAt: true,
      },
      take: limit + 1,
    })

    let nextCursor: string | null = null
    if (users.length > limit) {
      const next = users.pop()!
      nextCursor = next.id
    }

    return { users, cursor: nextCursor }
  }

  async updateRole(targetId: string, role: Role, admin: User) {
    if (targetId === admin.id) throw new CannotChangeOwnRoleError()

    try {
      return await this.db.user.update({
        where: { id: targetId },
        data: { role },
        select: {
          id: true,
          username: true,
          displayName: true,
          role: true,
        },
      })
    } catch (err) {
      if (isNotFound(err)) throw new UserNotFoundError()
      throw err
    }
  }

  async revokeUserSessions(targetId: string) {
    const target = await this.db.user.findUnique({
      where: { id: targetId },
      select: { id: true },
    })
    if (!target) throw new UserNotFoundError()

    const res = await this.db.session.updateMany({
      where: { userId: targetId, revokedAt: null },
      data: { revokedAt: new Date() },
    })

    return { revokedCount: res.count }
  }
}
