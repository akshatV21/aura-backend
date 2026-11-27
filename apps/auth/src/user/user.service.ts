import { Injectable } from '@nestjs/common'
import { DatabaseService, isUniqueViolation } from '@app/database'
import { CursorPaginationDto, User } from '@app/utils'
import { compare, hash } from 'bcrypt'
import { FollowOwnError, InvalidCurrentPasswordError, UserNotFoundError } from '../utils/errors'
import { ChangePasswordDto } from './dtos/change-password.dto'
import { UpdateProfileDto } from './dtos/update-profile.dto'

const BCRYPT_ROUNDS = 12

@Injectable()
export class UserService {
  constructor(private readonly db: DatabaseService) {}

  async me(user: User) {
    const found = await this.db.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatar: true,
        role: true,
        followerCount: true,
        followingCount: true,
        createdAt: true,
      },
    })

    if (!found) throw new UserNotFoundError()

    return {
      id: found.id,
      username: found.username,
      displayName: found.displayName,
      avatar: found.avatar,
      role: found.role,
      stats: {
        followers: found.followerCount,
        following: found.followingCount,
      },
      createdAt: found.createdAt,
    }
  }

  async profile(username: string, user: User) {
    const normalized = username.trim().toLowerCase()

    const found = await this.db.user.findUnique({
      where: { username: normalized },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatar: true,
        role: true,
        followerCount: true,
        followingCount: true,
        followers: {
          where: { followerId: user.id },
          select: { followerId: true },
        },
      },
    })

    if (!found) throw new UserNotFoundError()

    return {
      id: found.id,
      username: found.username,
      displayName: found.displayName,
      avatar: found.avatar,
      role: found.role,
      stats: {
        followers: found.followerCount,
        following: found.followingCount,
      },
      same: found.id === user.id,
      isFollowing: found.followers.length > 0,
    }
  }

  async updateProfile(data: UpdateProfileDto, user: User) {
    return this.db.user.update({
      where: { id: user.id },
      data: { displayName: data.displayName },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatar: true,
        role: true,
      },
    })
  }

  async changePassword(data: ChangePasswordDto, user: User) {
    const found = await this.db.user.findUnique({
      where: { id: user.id },
      select: { password: true },
    })

    if (!found) throw new UserNotFoundError()

    const valid = await compare(data.currentPassword, found.password)
    if (!valid) throw new InvalidCurrentPasswordError()

    const hashedPassword = await hash(data.newPassword, BCRYPT_ROUNDS)

    await this.db.$transaction([
      this.db.user.update({
        where: { id: user.id },
        data: { password: hashedPassword },
      }),
      this.db.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ])
  }

  async follow(targetId: string, user: User) {
    if (targetId === user.id) throw new FollowOwnError()

    const target = await this.db.user.findUnique({
      where: { id: targetId },
      select: { id: true },
    })
    if (!target) throw new UserNotFoundError()

    try {
      await this.db.$transaction([
        this.db.userFollow.create({
          data: { followerId: user.id, followingId: targetId },
        }),
        this.db.user.update({
          where: { id: user.id },
          data: { followingCount: { increment: 1 } },
        }),
        this.db.user.update({
          where: { id: targetId },
          data: { followerCount: { increment: 1 } },
        }),
      ])
    } catch (err) {
      if (isUniqueViolation(err)) return { following: true }
      throw err
    }

    return { following: true }
  }

  async unfollow(targetId: string, user: User) {
    await this.db.$transaction(async tx => {
      const deleted = await tx.userFollow.deleteMany({
        where: { followerId: user.id, followingId: targetId },
      })

      if (deleted.count > 0) {
        await tx.user.update({
          where: { id: user.id },
          data: { followingCount: { decrement: 1 } },
        })
        await tx.user.update({
          where: { id: targetId },
          data: { followerCount: { decrement: 1 } },
        })
      }
    })

    return { following: false }
  }

  async followers(targetId: string, pagination: CursorPaginationDto) {
    const target = await this.db.user.findUnique({
      where: { id: targetId },
      select: { id: true },
    })
    if (!target) throw new UserNotFoundError()

    const limit = pagination.limit ?? 20

    const rows = await this.db.userFollow.findMany({
      where: { followingId: targetId },
      cursor: pagination.cursor
        ? { followerId_followingId: { followerId: pagination.cursor, followingId: targetId } }
        : undefined,
      orderBy: { createdAt: 'desc' },
      select: {
        followerId: true,
        follower: {
          select: { id: true, username: true, displayName: true, avatar: true },
        },
      },
      take: limit + 1,
    })

    let nextCursor: string | null = null
    if (rows.length > limit) {
      const next = rows.pop()!
      nextCursor = next.followerId
    }

    return {
      followers: rows.map(r => r.follower),
      cursor: nextCursor,
    }
  }

  async following(targetId: string, pagination: CursorPaginationDto) {
    const target = await this.db.user.findUnique({
      where: { id: targetId },
      select: { id: true },
    })
    if (!target) throw new UserNotFoundError()

    const limit = pagination.limit ?? 20

    const rows = await this.db.userFollow.findMany({
      where: { followerId: targetId },
      cursor: pagination.cursor
        ? { followerId_followingId: { followerId: targetId, followingId: pagination.cursor } }
        : undefined,
      orderBy: { createdAt: 'desc' },
      select: {
        followingId: true,
        following: {
          select: { id: true, username: true, displayName: true, avatar: true },
        },
      },
      take: limit + 1,
    })

    let nextCursor: string | null = null
    if (rows.length > limit) {
      const next = rows.pop()!
      nextCursor = next.followingId
    }

    return {
      following: rows.map(r => r.following),
      cursor: nextCursor,
    }
  }

  async search(query: string | undefined, user: User) {
    const q = query?.trim()
    if (!q) return []

    return this.db.user.findMany({
      where: {
        id: { not: user.id },
        OR: [{ username: { contains: q, mode: 'insensitive' } }, { displayName: { contains: q, mode: 'insensitive' } }],
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatar: true,
      },
      take: 20,
    })
  }
}
