import { DatabaseService } from '@app/database'
import { hash } from 'bcrypt'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { Role } from 'generated/prisma/enums'
import { FollowOwnError, InvalidCurrentPasswordError, UserNotFoundError } from '../utils/errors'
import { UserService } from './user.service'

describe('UserService', () => {
  let db: DeepMockProxy<DatabaseService>
  let service: UserService

  const actor = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    service = new UserService(db)
  })

  it('returns formatted user profile from me()', async () => {
    const createdAt = new Date()
    db.user.findUnique.mockResolvedValue({
      id: 'user_1',
      username: 'alice',
      displayName: 'Alice',
      avatar: null,
      role: Role.user,
      followerCount: 4,
      followingCount: 2,
      createdAt,
    } as any)

    const res = await service.me(actor)
    expect(res).toEqual({
      id: 'user_1',
      username: 'alice',
      displayName: 'Alice',
      avatar: null,
      role: Role.user,
      stats: { followers: 4, following: 2 },
      createdAt,
    })
  })

  it('returns isFollowing and same flags on profile()', async () => {
    db.user.findUnique.mockResolvedValue({
      id: 'user_2',
      username: 'bob',
      displayName: 'Bob',
      avatar: null,
      role: Role.uploader,
      followerCount: 10,
      followingCount: 3,
      followers: [{ followerId: 'user_1' }],
    } as any)

    const res = await service.profile('Bob', actor)
    expect(res.isFollowing).toBe(true)
    expect(res.same).toBe(false)
    expect(db.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { username: 'bob' } }))
  })

  it('throws UserNotFoundError when profile does not exist', async () => {
    db.user.findUnique.mockResolvedValue(null)
    await expect(service.profile('nobody', actor)).rejects.toThrow(UserNotFoundError)
  })

  it('verifies currentPassword and revokes sessions on changePassword()', async () => {
    const currentHash = await hash('OldPass123', 4)
    db.user.findUnique.mockResolvedValue({ password: currentHash } as any)
    db.$transaction.mockResolvedValue([{}, { count: 1 }])

    await expect(
      service.changePassword({ currentPassword: 'Wrong', newPassword: 'NewPass123' }, actor),
    ).rejects.toThrow(InvalidCurrentPasswordError)

    await service.changePassword({ currentPassword: 'OldPass123', newPassword: 'NewPass123' }, actor)
    expect(db.$transaction).toHaveBeenCalledTimes(1)
  })

  it('prevents self-follow and missing target on follow()', async () => {
    await expect(service.follow('user_1', actor)).rejects.toThrow(FollowOwnError)

    db.user.findUnique.mockResolvedValue(null)
    await expect(service.follow('user_2', actor)).rejects.toThrow(UserNotFoundError)
  })

  it('handles duplicate follow idempotently on P2002', async () => {
    db.user.findUnique.mockResolvedValue({ id: 'user_2' } as any)
    db.$transaction.mockRejectedValue({ code: 'P2002' })

    const res = await service.follow('user_2', actor)
    expect(res).toEqual({ following: true })
  })

  it('decrements counts only when unfollow deletes a row', async () => {
    const tx = mockDeep<DatabaseService>()
    tx.userFollow.deleteMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 })
    db.$transaction.mockImplementation((cb: any) => cb(tx))

    await service.unfollow('user_2', actor)
    expect(tx.user.update).not.toHaveBeenCalled()

    await service.unfollow('user_2', actor)
    expect(tx.user.update).toHaveBeenCalledTimes(2)
  })

  it('cursor-paginates followers with limit + 1 pop()', async () => {
    db.user.findUnique.mockResolvedValue({ id: 'user_1' } as any)
    db.userFollow.findMany.mockResolvedValue([
      { followerId: 'u2', follower: { id: 'u2', username: 'b', displayName: 'B', avatar: null } },
      { followerId: 'u3', follower: { id: 'u3', username: 'c', displayName: 'C', avatar: null } },
      { followerId: 'u4', follower: { id: 'u4', username: 'd', displayName: 'D', avatar: null } },
    ] as any)

    const res = await service.followers('user_1', { limit: 2 })
    expect(res.followers).toHaveLength(2)
    expect(res.cursor).toBe('u4')
  })
})
