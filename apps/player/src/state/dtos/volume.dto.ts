import { IsInt, Max, Min } from 'class-validator'

export class VolumeDto {
  @IsInt()
  @Min(0)
  @Max(100)
  volume!: number
}
