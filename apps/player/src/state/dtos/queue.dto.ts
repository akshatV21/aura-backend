import { IsNotEmpty, IsString } from 'class-validator'

export class QueueDto {
  @IsNotEmpty()
  @IsString()
  trackId!: string
}
