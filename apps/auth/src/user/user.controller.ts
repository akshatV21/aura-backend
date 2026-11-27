import { Body, Controller, Delete, Get, Patch, Put, Query } from '@nestjs/common'
import { Auth, AuthUser, HttpResponse, User } from '@app/utils'
import { ChangePasswordDto } from './dtos/change-password.dto'
import { SearchUsersDto } from './dtos/search-users.dto'
import { UpdateProfileDto } from './dtos/update-profile.dto'
import { UserFollowListQueryDto } from './dtos/user-follow-list-query.dto'
import { UserIdQueryDto } from './dtos/user-id-query.dto'
import { UsernameQueryDto } from './dtos/username-query.dto'
import { UserService } from './user.service'

@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('me')
  @Auth()
  async httpGetMe(@AuthUser() user: User): HttpResponse {
    const profile = await this.userService.me(user)
    return { success: true, message: 'User details fetched successfully.', data: { user: profile } }
  }

  @Patch('profile')
  @Auth()
  async httpUpdateProfile(@Body() data: UpdateProfileDto, @AuthUser() user: User): HttpResponse {
    const updated = await this.userService.updateProfile(data, user)
    return { success: true, message: 'Profile updated successfully.', data: { user: updated } }
  }

  @Patch('password')
  @Auth()
  async httpChangePassword(@Body() data: ChangePasswordDto, @AuthUser() user: User): HttpResponse {
    await this.userService.changePassword(data, user)
    return { success: true, message: 'Password updated and sessions revoked successfully.' }
  }

  @Get('search')
  @Auth()
  async httpSearchUsers(@Query() query: SearchUsersDto, @AuthUser() user: User): HttpResponse {
    const users = await this.userService.search(query.q, user)
    return { success: true, message: 'Users searched successfully.', data: { users } }
  }

  @Put('follow')
  @Auth()
  async httpFollow(@Query() query: UserIdQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.userService.follow(query.userId, user)
    return { success: true, message: 'Followed user successfully.', data: res }
  }

  @Delete('follow')
  @Auth()
  async httpUnfollow(@Query() query: UserIdQueryDto, @AuthUser() user: User): HttpResponse {
    const res = await this.userService.unfollow(query.userId, user)
    return { success: true, message: 'Unfollowed user successfully.', data: res }
  }

  @Get('followers')
  @Auth()
  async httpGetFollowers(@Query() query: UserFollowListQueryDto): HttpResponse {
    const res = await this.userService.followers(query.userId, query)
    return { success: true, message: 'Fetched followers successfully.', data: res }
  }

  @Get('following')
  @Auth()
  async httpGetFollowing(@Query() query: UserFollowListQueryDto): HttpResponse {
    const res = await this.userService.following(query.userId, query)
    return { success: true, message: 'Fetched following successfully.', data: res }
  }

  @Get()
  @Auth()
  async httpGetProfile(@Query() query: UsernameQueryDto, @AuthUser() user: User): HttpResponse {
    const profile = await this.userService.profile(query.username, user)
    return { success: true, message: 'Fetched profile successfully.', data: { profile } }
  }
}
