import { ArrayMaxSize, IsArray, IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator'
import { ContextType } from 'generated/prisma/enums'

export class PlayDto {
  @IsOptional()
  @IsString()
  trackId?: string

  @IsOptional()
  @IsEnum(ContextType)
  contextType?: ContextType

  @IsOptional()
  @IsString()
  contextId?: string

  @IsOptional()
  @IsInt()
  @Min(0)
  positionMs?: number

  @IsOptional()
  @IsString()
  deviceId?: string

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(200)
  queue?: string[]
}
