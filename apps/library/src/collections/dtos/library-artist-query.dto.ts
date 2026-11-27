import { Transform } from 'class-transformer'
import { IsNotEmpty, IsString } from 'class-validator'

export class LibraryArtistQueryDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  artistId!: string
}
