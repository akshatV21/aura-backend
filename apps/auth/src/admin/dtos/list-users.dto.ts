import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator'
import { CursorPaginationDto } from '@app/utils'
import { Role } from 'generated/prisma/enums'

export class ListUsersQueryDto extends CursorPaginationDto {
  @IsOptional()
  @IsEnum(Role)
  role?: Role

  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string
}
