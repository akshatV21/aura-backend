import { Role } from 'generated/prisma/enums'

export type HttpResponse<T = Record<string, unknown>> = Promise<{
  success: boolean
  message: string
  data?: T
}>

export type AuthOptions = {
  isOpen?: boolean
  roles?: Role[]
}

export type User = {
  id: string
  role: Role
}

export type RealtimeDispatchPayload<T = Record<string, unknown>> = {
  userId: string
  event: string
  data: T
}

export type HealthModuleOptions = {
  service: string
  checkDb?: boolean
  checkRedis?: boolean
}
