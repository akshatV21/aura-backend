import { Transform } from 'class-transformer'
import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator'
import { CursorPaginationDto } from '@app/utils'
import { AlbumType } from 'generated/prisma/enums'

export class ArtistAlbumsQueryDto extends CursorPaginationDto {
  @IsOptional()
  @IsEnum(AlbumType)
  type?: AlbumType

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeDrafts?: boolean
}

export class GetArtistAlbumsQueryDto extends ArtistAlbumsQueryDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  artistId!: string
}
