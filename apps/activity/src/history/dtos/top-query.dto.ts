import { Transform } from 'class-transformer'
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator'
import { TIME_RANGES, TimeRange } from '../../utils/constants'

export class TopQueryDto {
  @IsOptional()
  @IsIn(TIME_RANGES)
  range?: TimeRange

  @IsOptional()
  @Transform(({ value }) => (value !== undefined ? Number(value) : undefined))
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number
}
