import { bootstrapService } from '@app/utils'
import { PlayerModule } from './player.module'

void bootstrapService(PlayerModule, { name: 'player' })
