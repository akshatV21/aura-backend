import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { StorageError } from './storage.errors'
import { SignedDownloadResult, SignedUploadResult, StorageProvider } from './storage.interface'

@Injectable()
export class StorageService implements StorageProvider {
  private readonly client: SupabaseClient

  constructor(private readonly config: ConfigService) {
    const supabaseUrl = this.config.getOrThrow<string>('SUPABASE_URL')
    const supabaseKey = this.config.getOrThrow<string>('SUPABASE_KEY')

    this.client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  }

  async createSignedUploadUrl(bucket: string, path: string): Promise<SignedUploadResult> {
    const res = await this.client.storage.from(bucket).createSignedUploadUrl(path, { upsert: true })
    if (res.error || !res.data) {
      throw new StorageError(res.error?.message ?? 'Failed to create signed upload URL.')
    }
    return res.data
  }

  async createSignedUrl(bucket: string, path: string, expiresInSeconds = 3600): Promise<string> {
    const res = await this.client.storage.from(bucket).createSignedUrl(path, expiresInSeconds)
    if (res.error || !res.data) {
      throw new StorageError(res.error?.message ?? 'Failed to create signed download URL.')
    }
    return res.data.signedUrl
  }

  async createSignedUrls(bucket: string, paths: string[], expiresInSeconds = 3600): Promise<SignedDownloadResult[]> {
    if (paths.length === 0) return []

    const res = await this.client.storage.from(bucket).createSignedUrls(paths, expiresInSeconds)
    if (res.error || !res.data) {
      throw new StorageError(res.error?.message ?? 'Failed to create signed download URLs.')
    }

    return res.data.map(item => {
      if (item.error || !item.signedUrl || !item.path) {
        throw new StorageError(item.error ?? `Failed to sign object at '${item.path ?? 'unknown'}'.`)
      }
      return { path: item.path, signedUrl: item.signedUrl }
    })
  }

  getPublicUrl(bucket: string, path: string): string {
    return this.client.storage.from(bucket).getPublicUrl(path).data.publicUrl
  }

  async download(bucket: string, path: string): Promise<Buffer> {
    const res = await this.client.storage.from(bucket).download(path)
    if (res.error || !res.data) {
      throw new StorageError(res.error?.message ?? `Failed to download '${path}' from '${bucket}'.`)
    }

    const arrayBuffer = await res.data.arrayBuffer()
    return Buffer.from(arrayBuffer)
  }

  async upload(buffer: Buffer, bucket: string, path: string, contentType: string): Promise<{ path: string }> {
    const res = await this.client.storage.from(bucket).upload(path, buffer, { contentType, upsert: true })
    if (res.error || !res.data) {
      throw new StorageError(res.error?.message ?? `Failed to upload '${path}' to '${bucket}'.`)
    }
    return { path: res.data.path }
  }

  async delete(bucket: string, path: string): Promise<void> {
    await this.deleteMany(bucket, [path])
  }

  async deleteMany(bucket: string, paths: string[]): Promise<void> {
    if (paths.length === 0) return

    const res = await this.client.storage.from(bucket).remove(paths)
    if (res.error) {
      throw new StorageError(res.error.message)
    }
  }
}
