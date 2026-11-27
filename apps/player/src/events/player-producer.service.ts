import { InjectQueue } from '@nestjs/bullmq'
import { Injectable } from '@nestjs/common'
import { QUEUES } from '@app/utils'
import { Queue } from 'bullmq'
import { PlayEventJobData } from '../utils/constants'

@Injectable()
export class PlayerProducerService {
  constructor(@InjectQueue(QUEUES.PLAYS) private readonly playsQueue: Queue<PlayEventJobData>) {}

  async enqueuePlay(data: PlayEventJobData): Promise<void> {
    await this.playsQueue.add('record-play', data, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: true,
      removeOnFail: { count: 200 },
    })
  }
}
