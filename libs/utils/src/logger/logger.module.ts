import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { randomUUID } from 'node:crypto'
import { LoggerModule } from 'nestjs-pino'

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const isProd = config.get<string>('NODE_ENV') === 'production'
        const level = config.get<string>('LOG_LEVEL') ?? (isProd ? 'info' : 'debug')

        return {
          pinoHttp: {
            level,
            genReqId: req => {
              const incoming = req.headers['x-request-id']
              return Array.isArray(incoming) ? incoming[0] : (incoming ?? randomUUID())
            },
            redact: ['req.headers.authorization', 'req.headers.cookie'],
            transport: isProd
              ? undefined
              : {
                  target: 'pino-pretty',
                  options: {
                    colorize: true,
                    singleLine: true,
                    translateTime: 'SYS:standard',
                    ignore: 'pid,hostname',
                  },
                },
          },
        }
      },
    }),
  ],
  exports: [LoggerModule],
})
export class AppLoggerModule {}
