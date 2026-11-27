import { INestApplication, Type } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import helmet from 'helmet'
import { Logger } from 'nestjs-pino'
import { HttpExceptionFilter } from '../filters/http-exception.filter'
import { CustomValidationPipe } from '../validation-pipe'

export interface BootstrapOptions {
  name: string
  swagger?: boolean
  configure?: (app: INestApplication) => Promise<void> | void
}

export async function bootstrapService(rootModule: Type<unknown>, options: BootstrapOptions): Promise<void> {
  const app = await NestFactory.create(rootModule, { bufferLogs: true })
  const logger = app.get(Logger)
  app.useLogger(logger)

  const config = app.get(ConfigService)
  const port = config.get<number>('PORT') ?? 3000
  const nodeEnv = config.get<string>('NODE_ENV') ?? 'development'

  app.use(helmet())
  app.setGlobalPrefix('api')
  app.useGlobalPipes(new CustomValidationPipe())
  app.useGlobalFilters(new HttpExceptionFilter())
  app.enableShutdownHooks()

  if (options.configure) {
    await options.configure(app)
  }

  if (nodeEnv !== 'production' && options.swagger !== false) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle(`Aura ${options.name} API`)
      .setVersion('1.0')
      .addBearerAuth()
      .build()
    const document = SwaggerModule.createDocument(app, swaggerConfig)
    SwaggerModule.setup('api/docs', app, document)
  }

  await app.listen(port, '0.0.0.0')
  logger.log(`Aura [${options.name}] listening on port ${port} (${nodeEnv})`, 'Bootstrap')
}
