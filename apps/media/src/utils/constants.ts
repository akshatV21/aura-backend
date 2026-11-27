export const AUDIO_EXTENSIONS = ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus'] as const
export type AudioExtension = (typeof AUDIO_EXTENSIONS)[number]

export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'avif'] as const
export type ImageExtension = (typeof IMAGE_EXTENSIONS)[number]

export const CATALOG_UPLOAD_KINDS = ['audio', 'album_cover', 'artist_avatar', 'artist_banner'] as const
export type CatalogUploadKind = (typeof CATALOG_UPLOAD_KINDS)[number]

export const IMAGE_KINDS = ['album_cover', 'artist_avatar', 'artist_banner', 'user_avatar', 'playlist_cover'] as const
export type ImageKind = (typeof IMAGE_KINDS)[number]

export const MAX_IMAGE_DIMENSION = 8000
export const MAX_AUDIO_DURATION_MS = 20 * 60 * 1000

export interface ImageVariantSpec {
  name: string
  width: number
  height: number
}

export const SQUARE_IMAGE_VARIANTS: readonly ImageVariantSpec[] = [
  { name: 'sm', width: 64, height: 64 },
  { name: 'md', width: 300, height: 300 },
  { name: 'lg', width: 640, height: 640 },
]

export const BANNER_IMAGE_VARIANTS: readonly ImageVariantSpec[] = [
  { name: 'md', width: 1280, height: 400 },
  { name: 'lg', width: 2560, height: 800 },
]

export interface AudioJobData {
  trackId: string
  path: string
  requestedBy: string
}

export interface ImageJobData {
  kind: ImageKind
  targetId: string
  path: string
  requestedBy: string
}
