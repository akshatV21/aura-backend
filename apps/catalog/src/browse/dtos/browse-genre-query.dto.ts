import { Transform } from 'class-transformer'
import { IsNotEmpty, IsString } from 'class-validator'
import { CursorPaginationDto } from '@app/utils'

export class BrowseGenreQueryDto extends CursorPaginationDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  slug!: string
}
