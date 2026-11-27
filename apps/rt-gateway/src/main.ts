import { ConfigService } from '@nestjs/config'
import { bootstrapService } from '@app/utils'
import { parseCorsOrigins, RedisIoAdapter } from './redis-io.adapter'
import { RtGatewayModule } from './rt-gateway.module'

void bootstrapService(RtGatewayModule, {
  name: 'rt-gateway',
  configure: app => {
    const config = app.get(ConfigService)
    const corsOrigins = parseCorsOrigins(config.get<string>('CORS_ORIGINS'), config.get<string>('NODE_ENV'))
    const redisIoAdapter = new RedisIoAdapter(app, corsOrigins)
    redisIoAdapter.connectToRedis(config.getOrThrow<string>('REDIS_URL'))
    app.useWebSocketAdapter(redisIoAdapter)
  },
})
