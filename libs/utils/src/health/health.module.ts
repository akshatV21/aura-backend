import { DynamicModule, Module } from '@nestjs/common'
import { HEALTH_OPTIONS_KEY } from '../constants'
import { HealthModuleOptions } from '../types'
import { HealthController } from './health.controller'

@Module({})
export class HealthModule {
  static forRoot(options: HealthModuleOptions): DynamicModule {
    return {
      module: HealthModule,
      controllers: [HealthController],
      providers: [
        {
          provide: HEALTH_OPTIONS_KEY,
          useValue: options,
        },
      ],
    }
  }
}
