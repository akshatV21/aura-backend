import { DatabaseService } from '@app/database'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { Role } from 'generated/prisma/enums'
import { CannotChangeOwnRoleError, UserNotFoundError } from '../utils/errors'
import { AdminService } from './admin.service'

describe('AdminService', () => {
  let db: DeepMockProxy<DatabaseService>
  let service: AdminService

  const admin = { id: 'admin_1', role: Role.admin }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    service = new AdminService(db)
  })

  it('lists users with cursor pagination and filters', async () => {
    db.user.findMany.mockResolvedValue([
      { id: 'u1', username: 'a', displayName: 'A', avatar: null, role: Role.user, createdAt: new Date() },
      { id: 'u2', username: 'b', displayName: 'B', avatar: null, role: Role.uploader, createdAt: new Date() },
    ] as any)

    const res = await service.listUsers({ limit: 1, role: Role.uploader, q: 'b' })
    expect(res.users).toHaveLength(1)
    expect(res.cursor).toBe('u2')
  })

  it('assigns uploader role and prevents self role change', async () => {
    await expect(service.updateRole('admin_1', Role.user, admin)).rejects.toThrow(CannotChangeOwnRoleError)

    db.user.update.mockResolvedValue({
      id: 'u2',
      username: 'friend',
      displayName: 'Friend',
      role: Role.uploader,
    } as any)

    const updated = await service.updateRole('u2', Role.uploader, admin)
    expect(updated.role).toBe(Role.uploader)
  })

  it('throws UserNotFoundError when updating role of missing user', async () => {
    db.user.update.mockRejectedValue({ code: 'P2025' })

    await expect(service.updateRole('missing', Role.uploader, admin)).rejects.toThrow(UserNotFoundError)
  })

  it('revokes all active sessions for a target user', async () => {
    db.user.findUnique.mockResolvedValue({ id: 'u2' } as any)
    db.session.updateMany.mockResolvedValue({ count: 3 })

    const res = await service.revokeUserSessions('u2')
    expect(res).toEqual({ revokedCount: 3 })
  })
})
