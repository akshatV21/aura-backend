import { ArgumentsHost, BadRequestException, NotFoundException } from '@nestjs/common'
import { HttpExceptionFilter } from './http-exception.filter'

function createMockHost() {
  const json = jest.fn()
  const status = jest.fn().mockReturnValue({ json })
  const response = { status }
  const request = { method: 'GET', url: '/api/test' }

  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost

  return { host, status, json }
}

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter()

  it('preserves structured domain errors without modification', () => {
    const { host, status, json } = createMockHost()
    const error = new NotFoundException({
      success: false,
      error: 'TrackNotFound',
      message: 'Track was not found.',
    })

    filter.catch(error, host)

    expect(status).toHaveBeenCalledWith(404)
    expect(json).toHaveBeenCalledWith({
      success: false,
      error: 'TrackNotFound',
      message: 'Track was not found.',
    })
  })

  it('normalizes standard Nest HttpException into Lumina envelope', () => {
    const { host, status, json } = createMockHost()
    const error = new BadRequestException('Bad input')

    filter.catch(error, host)

    expect(status).toHaveBeenCalledWith(400)
    expect(json).toHaveBeenCalledWith({
      success: false,
      error: 'Bad Request',
      message: 'Bad input',
    })
  })

  it('maps uncaught Prisma P2025 to 404 RecordNotFound', () => {
    const { host, status, json } = createMockHost()

    filter.catch({ code: 'P2025' }, host)

    expect(status).toHaveBeenCalledWith(404)
    expect(json).toHaveBeenCalledWith({
      success: false,
      error: 'RecordNotFound',
      message: 'Requested record was not found.',
    })
  })

  it('hides internal details on unknown errors', () => {
    const { host, status, json } = createMockHost()

    filter.catch(new Error('sensitive db password leak'), host)

    expect(status).toHaveBeenCalledWith(500)
    expect(json).toHaveBeenCalledWith({
      success: false,
      error: 'InternalServerError',
      message: 'An unexpected error occurred.',
    })
  })
})
