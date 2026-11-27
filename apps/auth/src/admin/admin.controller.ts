import { Body, Controller, Delete, Get, Patch, Query } from '@nestjs/common'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { Role } from 'generated/prisma/enums'
import { AdminService } from './admin.service'
import { AdminUserIdQueryDto } from './dtos/admin-user-id-query.dto'
import { ListUsersQueryDto } from './dtos/list-users.dto'
import { UpdateRoleDto } from './dtos/update-role.dto'

@Controller('admin')
@Auth({ roles: [Role.admin] })
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('users')
  async httpListUsers(@Query() query: ListUsersQueryDto): HttpResponse {
    const res = await this.adminService.listUsers(query)
    return { success: true, message: 'Users fetched successfully.', data: res }
  }

  @Patch('users/role')
  async httpUpdateRole(
    @Query() query: AdminUserIdQueryDto,
    @Body() data: UpdateRoleDto,
    @AuthUser() admin: User,
  ): HttpResponse {
    const user = await this.adminService.updateRole(query.userId, data.role, admin)
    return { success: true, message: 'User role updated successfully.', data: { user } }
  }

  @Delete('users/sessions')
  async httpRevokeUserSessions(@Query() query: AdminUserIdQueryDto): HttpResponse {
    const res = await this.adminService.revokeUserSessions(query.userId)
    return { success: true, message: 'User sessions revoked successfully.', data: res }
  }
}
