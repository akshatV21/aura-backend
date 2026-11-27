import { IsIn, IsNotEmpty, IsString } from 'class-validator'

const CATALOG_IMAGE_KINDS = ['album_cover', 'artist_avatar', 'artist_banner'] as const
export type CatalogImageKind = (typeof CATALOG_IMAGE_KINDS)[number]

export class CatalogImageUploadedDto {
  @IsNotEmpty()
  @IsIn(CATALOG_IMAGE_KINDS)
  kind!: CatalogImageKind

  @IsNotEmpty()
  @IsString()
  targetId!: string

  @IsNotEmpty()
  @IsString()
  path!: string
}
