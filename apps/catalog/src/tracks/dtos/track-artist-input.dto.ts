import { IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator'
import { ArtistRole } from 'generated/prisma/enums'

export class TrackArtistInputDto {
  @IsNotEmpty()
  @IsString()
  artistId!: string

  @IsNotEmpty()
  @IsEnum(ArtistRole)
  role!: ArtistRole

  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number
}
