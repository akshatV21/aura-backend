import { Transform } from 'class-transformer'
import {
  IsArray,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator'
import { AlbumType } from 'generated/prisma/enums'

export class CreateAlbumDto {
  @IsNotEmpty()
  @IsString()
  artistId!: string

  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @Matches(/^[a-z0-9-]+$/, { message: 'Slug may only contain lowercase letters, numbers, and hyphens.' })
  @MaxLength(150)
  slug?: string

  @IsOptional()
  @IsEnum(AlbumType)
  type?: AlbumType

  @IsOptional()
  @IsISO8601()
  releaseDate?: string

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(120)
  label?: string

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  genreIds?: string[]
}
