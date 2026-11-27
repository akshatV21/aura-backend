import { plainToInstance } from 'class-transformer'
import { IsEnum, IsInt, IsOptional, IsString, Min, MinLength, validateSync } from 'class-validator'

export enum NodeEnv {
  development = 'development',
  production = 'production',
  test = 'test',
}

export class EnvironmentVariables {
  @IsOptional()
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.development

  @IsOptional()
  @IsInt()
  @Min(1)
  PORT: number = 3000

  @IsOptional()
  @IsString()
  LOG_LEVEL: string = 'info'

  @IsOptional()
  @IsString()
  DATABASE_URL?: string

  @IsString()
  @MinLength(1)
  REDIS_URL!: string

  @IsString()
  @MinLength(16)
  AUTH_KEY!: string

  @IsOptional()
  @IsString()
  ACCESS_TOKEN_TTL: string = '15m'

  @IsOptional()
  @IsInt()
  @Min(1)
  REFRESH_TOKEN_TTL_DAYS: number = 30

  @IsOptional()
  @IsString()
  SUPABASE_URL?: string

  @IsOptional()
  @IsString()
  SUPABASE_KEY?: string

  @IsOptional()
  @IsString()
  HLS_BITRATES: string = '64k,128k,256k'

  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string
}

export function validateEnv(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  })

  const errors = validateSync(validatedConfig, { skipMissingProperties: false })
  if (errors.length > 0) {
    const messages = errors.flatMap(err => Object.values(err.constraints ?? {}))
    throw new Error(`Environment validation failed: ${messages.join('; ')}`)
  }

  return validatedConfig
}
