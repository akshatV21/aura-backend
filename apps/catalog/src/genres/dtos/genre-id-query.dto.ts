import { Transform } from 'class-transformer'
import { IsNotEmpty, IsString } from 'class-validator'

export class GenreIdQueryDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  genreId!: string
}
