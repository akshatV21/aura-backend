import { Global, Module } from '@nestjs/common'
import { STORAGE_PROVIDER } from './storage.interface'
import { StorageService } from './supabase-storage.service'

@Global()
@Module({
  providers: [
    StorageService,
    {
      provide: STORAGE_PROVIDER,
      useExisting: StorageService,
    },
  ],
  exports: [StorageService, STORAGE_PROVIDER],
})
export class StorageModule {}
