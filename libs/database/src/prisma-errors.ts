export function getPrismaErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code
    return typeof code === 'string' ? code : undefined
  }
  return undefined
}

export function isUniqueViolation(error: unknown): boolean {
  return getPrismaErrorCode(error) === 'P2002'
}

export function isNotFound(error: unknown): boolean {
  return getPrismaErrorCode(error) === 'P2025'
}

export function isForeignKeyViolation(error: unknown): boolean {
  return getPrismaErrorCode(error) === 'P2003'
}
