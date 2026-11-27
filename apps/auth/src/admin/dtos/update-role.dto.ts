import { IsEnum, IsNotEmpty } from 'class-validator'
import { Role } from 'generated/prisma/enums'

export class UpdateRoleDto {
  @IsNotEmpty()
  @IsEnum(Role)
  role!: Role
}
