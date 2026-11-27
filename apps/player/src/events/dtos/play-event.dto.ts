import { IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator'
import { ContextType } from 'generated/prisma/enums'
import { PLAY_EVENT_REASONS, PlayEventReason } from '../../utils/constants'

export class PlayEventDto {
  @IsNotEmpty()
  @IsString()
  trackId!: string

  @IsInt()
  @Min(0)
  msPlayed!: number

  @IsIn(PLAY_EVENT_REASONS)
  reason!: PlayEventReason

  @IsOptional()
  @IsEnum(ContextType)
  contextType?: ContextType

  @IsOptional()
  @IsString()
  contextId?: string
}
