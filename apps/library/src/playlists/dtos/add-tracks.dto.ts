import { ArrayMaxSize, ArrayMinSize, IsArray, IsString } from 'class-validator'

export class AddPlaylistTracksDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  trackIds!: string[]
}
