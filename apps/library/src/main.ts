import { bootstrapService } from '@app/utils'
import { LibraryModule } from './library.module'

void bootstrapService(LibraryModule, { name: 'library' })
