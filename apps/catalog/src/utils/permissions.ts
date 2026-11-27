import { User } from '@app/utils'
import { Role } from 'generated/prisma/enums'
import { ForbiddenCatalogActionError } from './errors'

export function isStaff(role: Role): boolean {
  return role === Role.admin || role === Role.uploader
}

export function assertCanMutate(uploadedById: string | null, user: User): void {
  if (user.role === Role.admin) return
  if (user.role === Role.uploader && uploadedById === user.id) return
  throw new ForbiddenCatalogActionError()
}
