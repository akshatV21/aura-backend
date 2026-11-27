import { Transform } from 'class-transformer'
import { IsNotEmpty, IsString } from 'class-validator'
import { CursorPaginationDto } from '@app/utils'

export class UserFollowListQueryDto extends CursorPaginationDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  userId!: string
}
