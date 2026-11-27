import { Transform } from 'class-transformer'
import { IsIn, IsNotEmpty, IsString } from 'class-validator'
import { IMAGE_EXTENSIONS, ImageExtension } from '../utils/constants'

export class ImageExtDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase().replace(/^\./, '') : value))
  @IsString()
  @IsIn(IMAGE_EXTENSIONS)
  ext!: ImageExtension
}
