export const BUCKETS = {
  UPLOADS: 'uploads',
  AUDIO: 'audio',
  IMAGES: 'images',
} as const

export type StorageBucket = (typeof BUCKETS)[keyof typeof BUCKETS]

export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER')

export interface SignedUploadResult {
  signedUrl: string
  token: string
  path: string
}

export interface SignedDownloadResult {
  path: string
  signedUrl: string
}

export interface StorageProvider {
  createSignedUploadUrl(bucket: string, path: string): Promise<SignedUploadResult>
  createSignedUrl(bucket: string, path: string, expiresInSeconds?: number): Promise<string>
  createSignedUrls(bucket: string, paths: string[], expiresInSeconds?: number): Promise<SignedDownloadResult[]>
  getPublicUrl(bucket: string, path: string): string
  download(bucket: string, path: string): Promise<Buffer>
  upload(buffer: Buffer, bucket: string, path: string, contentType: string): Promise<{ path: string }>
  delete(bucket: string, path: string): Promise<void>
  deleteMany(bucket: string, paths: string[]): Promise<void>
}
