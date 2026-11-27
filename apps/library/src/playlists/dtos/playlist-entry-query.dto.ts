import { Transform } from 'class-transformer'
import { IsNotEmpty, IsString } from 'class-validator'

export class PlaylistEntryQueryDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  playlistId!: string

  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  entryId!: string
}
