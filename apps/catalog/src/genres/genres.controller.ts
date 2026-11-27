import { Body, Controller, Delete, Get, Post, Query } from '@nestjs/common'
import { Auth, HttpResponse } from '@app/utils'
import { Role } from 'generated/prisma/enums'
import { CreateGenreDto } from './dtos/create-genre.dto'
import { GenreIdQueryDto } from './dtos/genre-id-query.dto'
import { GenresService } from './genres.service'

@Controller('genres')
export class GenresController {
  constructor(private readonly genresService: GenresService) {}

  @Get()
  @Auth()
  async httpListGenres(): HttpResponse {
    const genres = await this.genresService.list()
    return { success: true, message: 'Genres fetched successfully.', data: { genres } }
  }

  @Post()
  @Auth({ roles: [Role.admin] })
  async httpCreateGenre(@Body() data: CreateGenreDto): HttpResponse {
    const genre = await this.genresService.create(data)
    return { success: true, message: 'Genre created successfully.', data: { genre } }
  }

  @Delete()
  @Auth({ roles: [Role.admin] })
  async httpDeleteGenre(@Query() query: GenreIdQueryDto): HttpResponse {
    await this.genresService.delete(query.genreId)
    return { success: true, message: 'Genre deleted successfully.' }
  }
}
