import { IsNotEmpty, IsString, IsStrongPassword } from 'class-validator'

export class ChangePasswordDto {
  @IsNotEmpty()
  @IsString()
  currentPassword!: string

  @IsNotEmpty()
  @IsString()
  @IsStrongPassword({ minLength: 8, minLowercase: 1, minUppercase: 1, minNumbers: 1, minSymbols: 0 })
  newPassword!: string
}
