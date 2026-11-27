import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common'
import { isNotFound, isUniqueViolation } from '@app/database'

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name)

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const response = ctx.getResponse()
    const request = ctx.getRequest()

    const { status, body } = this.normalize(exception)

    if (status >= 500) {
      this.logger.error(
        `${request?.method ?? 'HTTP'} ${request?.url ?? ''} -> ${status}`,
        exception instanceof Error ? exception.stack : String(exception),
      )
    }

    response.status(status).json(body)
  }

  private normalize(exception: unknown): { status: number; body: Record<string, unknown> } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus()
      const res = exception.getResponse()

      if (typeof res === 'object' && res !== null) {
        const record = res as Record<string, unknown>
        if (record.success === false && typeof record.error === 'string') {
          return { status, body: record }
        }
        return {
          status,
          body: {
            success: false,
            error: typeof record.error === 'string' ? record.error : exception.name,
            message: record.message ?? exception.message,
            ...(record.data ? { data: record.data } : {}),
          },
        }
      }

      return {
        status,
        body: {
          success: false,
          error: exception.name,
          message: typeof res === 'string' ? res : exception.message,
        },
      }
    }

    if (isNotFound(exception)) {
      return {
        status: HttpStatus.NOT_FOUND,
        body: {
          success: false,
          error: 'RecordNotFound',
          message: 'Requested record was not found.',
        },
      }
    }

    if (isUniqueViolation(exception)) {
      return {
        status: HttpStatus.CONFLICT,
        body: {
          success: false,
          error: 'Conflict',
          message: 'A record with this unique value already exists.',
        },
      }
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: {
        success: false,
        error: 'InternalServerError',
        message: 'An unexpected error occurred.',
      },
    }
  }
}
