import { Transform } from 'class-transformer'
import { IsNotEmpty, IsOptional, IsString, IsStrongPassword, Matches, MaxLength, MinLength } from 'class-validator'

export class RegisterDto {
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  @Matches(/^[a-z0-9_.-]+$/, {
    message: 'Username may only contain letters, numbers, dots, underscores, and hyphens.',
  })
  username!: string

  @IsNotEmpty()
  @IsString()
  @IsStrongPassword({ minLength: 8, minLowercase: 1, minUppercase: 1, minNumbers: 1, minSymbols: 0 })
  password!: string

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  displayName?: string
}
