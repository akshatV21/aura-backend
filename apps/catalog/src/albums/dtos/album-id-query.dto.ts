import { Transform } from 'class-transformer'
import { IsNotEmpty, IsString } from 'class-validator'

export class AlbumIdQueryDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  albumId!: string
}
