import { Transform } from 'class-transformer'
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator'

export const SEARCH_TYPES = ['all', 'tracks', 'albums', 'artists', 'playlists'] as const
export type SearchType = (typeof SEARCH_TYPES)[number]

export class SearchQueryDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q!: string

  @IsOptional()
  @IsIn(SEARCH_TYPES)
  type?: SearchType

  @IsOptional()
  @Transform(({ value }) => (value !== undefined ? Number(value) : undefined))
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number

  @IsOptional()
  @Transform(({ value }) => (value !== undefined ? Number(value) : undefined))
  @IsInt()
  @Min(0)
  @Max(500)
  offset?: number
}
