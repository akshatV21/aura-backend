import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { QUEUES } from '@app/utils'
import { Queue } from 'bullmq'
import { ACTIVITY_JOBS, FLUSH_INTERVAL_MS } from '../utils/constants'

@Injectable()
export class ActivitySchedulerService implements OnModuleInit {
  private readonly logger = new Logger(ActivitySchedulerService.name)

  constructor(
    @InjectQueue(QUEUES.ACTIVITY) private readonly activityQueue: Queue,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get<string>('NODE_ENV') === 'test') return

    await this.activityQueue.upsertJobScheduler(
      'flush-plays-scheduler',
      { every: FLUSH_INTERVAL_MS },
      { name: ACTIVITY_JOBS.FLUSH_PLAYS },
    )

    await this.activityQueue.upsertJobScheduler(
      'monthly-listeners-scheduler',
      { pattern: '0 2 * * *' },
      { name: ACTIVITY_JOBS.ROLLUP_MONTHLY_LISTENERS },
    )

    await this.activityQueue.upsertJobScheduler(
      'cooccurrence-scheduler',
      { pattern: '0 3 * * *' },
      { name: ACTIVITY_JOBS.BUILD_COOCCURRENCE },
    )

    this.logger.log('Activity recurring job schedulers registered')
  }
}
