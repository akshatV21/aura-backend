import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator'

export class TransferDto {
  @IsNotEmpty()
  @IsString()
  deviceId!: string

  @IsOptional()
  @IsBoolean()
  play?: boolean
}
