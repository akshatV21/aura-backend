import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { QUEUES } from '@app/utils'
import { PlayEventsController } from './play-events.controller'
import { PlayEventsService } from './play-events.service'
import { PlayerProducerService } from './player-producer.service'

@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.PLAYS })],
  controllers: [PlayEventsController],
  providers: [PlayEventsService, PlayerProducerService],
})
export class PlayEventsModule {}
