import { Transform, Type } from 'class-transformer'
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator'
import { TrackArtistInputDto } from './track-artist-input.dto'

export class CreateTrackDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string

  @IsOptional()
  @IsInt()
  @Min(1)
  discNumber?: number

  @IsInt()
  @Min(1)
  trackNumber!: number

  @IsOptional()
  @IsBoolean()
  explicit?: boolean

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TrackArtistInputDto)
  artists?: TrackArtistInputDto[]
}
