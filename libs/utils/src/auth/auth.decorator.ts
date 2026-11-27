import { SetMetadata } from '@nestjs/common'
import { AUTH_OPTIONS_KEY } from '../constants'
import { AuthOptions } from '../types'

export const Auth = (options?: AuthOptions) => {
  const final: AuthOptions = {
    isOpen: options?.isOpen ?? false,
    roles: options?.roles,
  }

  return SetMetadata(AUTH_OPTIONS_KEY, final)
}
