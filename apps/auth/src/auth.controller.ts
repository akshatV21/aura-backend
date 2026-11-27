import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post, Query, Req } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { Request } from 'express'
import { AuthService } from './auth.service'
import { LoginDto } from './dtos/login.dto'
import { LogoutDto } from './dtos/logout.dto'
import { RefreshDto } from './dtos/refresh.dto'
import { RegisterDto } from './dtos/register.dto'
import { SessionIdQueryDto } from './dtos/session-id-query.dto'
import { RequestMeta } from './utils/tokens'

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Auth({ isOpen: true })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async httpRegister(@Body() data: RegisterDto): HttpResponse {
    const user = await this.authService.register(data)
    return { success: true, message: 'User registered successfully.', data: { user } }
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Auth({ isOpen: true })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async httpLogin(@Body() data: LoginDto, @Req() req: Request): HttpResponse {
    const res = await this.authService.login(data, this.extractMeta(req))
    return { success: true, message: 'User logged in successfully.', data: res }
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Auth({ isOpen: true })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async httpRefresh(@Body() data: RefreshDto, @Req() req: Request): HttpResponse {
    const res = await this.authService.refresh(data.refreshToken, this.extractMeta(req))
    return { success: true, message: 'Token refreshed successfully.', data: res }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Auth()
  async httpLogout(@Body() data: LogoutDto, @AuthUser() user: User): HttpResponse {
    await this.authService.logout(user, data)
    return { success: true, message: 'Logged out successfully.' }
  }

  @Get('sessions')
  @Auth()
  async httpListSessions(@AuthUser() user: User): HttpResponse {
    const sessions = await this.authService.listSessions(user)
    return { success: true, message: 'Active sessions fetched successfully.', data: { sessions } }
  }

  @Delete('sessions/all')
  @Auth()
  async httpRevokeAllSessions(@AuthUser() user: User): HttpResponse {
    const res = await this.authService.revokeAllSessions(user)
    return { success: true, message: 'All sessions revoked successfully.', data: res }
  }

  @Delete('sessions')
  @Auth()
  async httpRevokeSession(@Query() query: SessionIdQueryDto, @AuthUser() user: User): HttpResponse {
    await this.authService.revokeSession(query.sessionId, user)
    return { success: true, message: 'Session revoked successfully.' }
  }

  private extractMeta(req: Request): RequestMeta {
    const ua = req.headers['user-agent']
    return {
      userAgent: typeof ua === 'string' ? ua : undefined,
      ip: req.ip,
    }
  }
}
