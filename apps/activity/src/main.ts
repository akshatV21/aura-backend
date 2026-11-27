import { bootstrapService } from '@app/utils'
import { ActivityModule } from './activity.module'

void bootstrapService(ActivityModule, { name: 'activity' })
