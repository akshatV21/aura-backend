import { Transform } from 'class-transformer'
import { IsNotEmpty, IsString } from 'class-validator'

export class PlaylistCollaboratorQueryDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  playlistId!: string

  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  userId!: string
}
