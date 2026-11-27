import { createHash, randomBytes } from 'node:crypto'

export interface RequestMeta {
  userAgent?: string
  ip?: string
}

export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function computeRefreshExpiry(ttlDays: number): Date {
  return new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000)
}
