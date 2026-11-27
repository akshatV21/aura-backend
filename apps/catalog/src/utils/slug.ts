import { BadRequestException } from '@nestjs/common'

export function slugify(input: string): string {
  const slug = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  if (!slug) {
    throw new BadRequestException({
      success: false,
      error: 'InvalidSlug',
      message: 'Unable to derive a valid slug from the provided value.',
    })
  }

  return slug
}
