import { IsOptional, IsString } from 'class-validator'

export class ReorderTrackDto {
  @IsOptional()
  @IsString()
  beforeId?: string

  @IsOptional()
  @IsString()
  afterId?: string
}
