import { IsEnum, IsOptional } from 'class-validator'
import { CursorPaginationDto } from '@app/utils'
import { AlbumType } from 'generated/prisma/enums'

export class NewReleasesQueryDto extends CursorPaginationDto {
  @IsOptional()
  @IsEnum(AlbumType)
  type?: AlbumType
}
