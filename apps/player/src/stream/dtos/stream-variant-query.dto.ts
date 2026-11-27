import { Transform } from 'class-transformer'
import { IsIn, IsNotEmpty, IsString } from 'class-validator'
import { ALLOWED_QUALITIES, StreamQuality } from '../../utils/constants'

export class StreamVariantQueryDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  trackId!: string

  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @IsIn(ALLOWED_QUALITIES)
  quality!: StreamQuality
}
