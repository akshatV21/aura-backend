import { IsOptional, IsString, MaxLength } from 'class-validator'
import { CursorPaginationDto } from '@app/utils'

export class ListArtistsQueryDto extends CursorPaginationDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string
}
