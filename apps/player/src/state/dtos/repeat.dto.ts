import { IsIn } from 'class-validator'
import { REPEAT_MODES, RepeatMode } from '../../utils/constants'

export class RepeatDto {
  @IsIn(REPEAT_MODES)
  repeat!: RepeatMode
}
