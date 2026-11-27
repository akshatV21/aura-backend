import { Logger } from '@nestjs/common'

export function safeEmit(promise: Promise<unknown>, logger: Logger, context: string): void {
  promise.catch((error: unknown) => {
    logger.error(
      `Async emit failed [${context}]: ${error instanceof Error ? error.message : String(error)}`,
      error instanceof Error ? error.stack : undefined,
    )
  })
}
