import { Transform } from 'class-transformer'
import { IsNotEmpty, IsString } from 'class-validator'
import { RecommendationsQueryDto } from './recommendations-query.dto'

export class TrackRadioQueryDto extends RecommendationsQueryDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  trackId!: string
}
