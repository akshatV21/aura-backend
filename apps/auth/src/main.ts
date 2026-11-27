import { bootstrapService } from '@app/utils'
import { AuthModule } from './auth.module'

void bootstrapService(AuthModule, { name: 'auth' })
