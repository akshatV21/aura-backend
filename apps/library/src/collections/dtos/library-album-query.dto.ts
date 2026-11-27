import { Transform } from 'class-transformer'
import { IsNotEmpty, IsString } from 'class-validator'

export class LibraryAlbumQueryDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  albumId!: string
}
