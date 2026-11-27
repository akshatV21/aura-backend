import { Injectable } from '@nestjs/common'
import { DatabaseService, isNotFound, isUniqueViolation } from '@app/database'
import { DuplicateGenreError, GenreNotFoundError } from '../utils/errors'
import { slugify } from '../utils/slug'
import { CreateGenreDto } from './dtos/create-genre.dto'

@Injectable()
export class GenresService {
  constructor(private readonly db: DatabaseService) {}

  async list() {
    return this.db.genre.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, slug: true },
    })
  }

  async create(data: CreateGenreDto) {
    const slug = slugify(data.slug ?? data.name)

    try {
      return await this.db.genre.create({
        data: { name: data.name, slug },
        select: { id: true, name: true, slug: true },
      })
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateGenreError()
      throw err
    }
  }

  async delete(id: string) {
    try {
      await this.db.genre.delete({ where: { id } })
    } catch (err) {
      if (isNotFound(err)) throw new GenreNotFoundError()
      throw err
    }
  }
}
