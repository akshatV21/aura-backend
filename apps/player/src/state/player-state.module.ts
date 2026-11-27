import { Module } from '@nestjs/common'
import { StreamModule } from '../stream/stream.module'
import { PlayerStateController } from './player-state.controller'
import { PlayerStateService } from './player-state.service'

@Module({
  imports: [StreamModule],
  controllers: [PlayerStateController],
  providers: [PlayerStateService],
})
export class PlayerStateModule {}
