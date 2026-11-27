import { IsNotEmpty, IsString } from 'class-validator'

export class UploadedFileDto {
  @IsNotEmpty()
  @IsString()
  path!: string
}
