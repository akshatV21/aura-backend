import { Transform } from 'class-transformer'
import { IsIn, IsNotEmpty, IsString } from 'class-validator'
import { CATALOG_UPLOAD_KINDS, CatalogUploadKind } from '../utils/constants'

export class CreateUploadUrlDto {
  @IsNotEmpty()
  @IsIn(CATALOG_UPLOAD_KINDS)
  kind!: CatalogUploadKind

  @IsNotEmpty()
  @IsString()
  targetId!: string

  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase().replace(/^\./, '') : value))
  @IsString()
  ext!: string
}
