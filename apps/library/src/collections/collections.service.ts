import { Injectable } from '@nestjs/common'
import { DatabaseService, isUniqueViolation } from '@app/database'
import { CursorPaginationDto, User } from '@app/utils'
import { AlbumStatus, TrackStatus } from 'generated/prisma/enums'
import { AlbumNotFoundError, ArtistNotFoundError, TrackNotFoundError } from '../utils/errors'
import { serializeTrack } from '../utils/serializers'

@Injectable()
export class CollectionsService {
  constructor(private readonly db: DatabaseService) {}

  async sidebar(user: User) {
    const [ownedPlaylists, collabPlaylists, followedPlaylists, savedAlbums, followedArtists, likedTracksCount] =
      await Promise.all([
        this.db.playlist.findMany({
          where: { ownerId: user.id },
          select: {
            id: true,
            name: true,
            cover: true,
            blurhash: true,
            color: true,
            trackCount: true,
            visibility: true,
            collaborative: true,
            updatedAt: true,
            owner: { select: { id: true, username: true, displayName: true } },
          },
        }),
        this.db.playlistCollaborator.findMany({
          where: { userId: user.id },
          select: {
            createdAt: true,
            playlist: {
              select: {
                id: true,
                name: true,
                cover: true,
                blurhash: true,
                color: true,
                trackCount: true,
                visibility: true,
                collaborative: true,
                updatedAt: true,
                owner: { select: { id: true, username: true, displayName: true } },
              },
            },
          },
        }),
        this.db.playlistFollow.findMany({
          where: { userId: user.id },
          select: {
            createdAt: true,
            playlist: {
              select: {
                id: true,
                name: true,
                cover: true,
                blurhash: true,
                color: true,
                trackCount: true,
                visibility: true,
                collaborative: true,
                updatedAt: true,
                owner: { select: { id: true, username: true, displayName: true } },
              },
            },
          },
        }),
        this.db.savedAlbum.findMany({
          where: { userId: user.id },
          select: {
            createdAt: true,
            album: {
              select: {
                id: true,
                title: true,
                slug: true,
                type: true,
                cover: true,
                blurhash: true,
                color: true,
                trackCount: true,
                artist: { select: { id: true, name: true, slug: true } },
              },
            },
          },
        }),
        this.db.artistFollow.findMany({
          where: { userId: user.id },
          select: {
            createdAt: true,
            artist: {
              select: {
                id: true,
                name: true,
                slug: true,
                avatar: true,
                blurhash: true,
                color: true,
              },
            },
          },
        }),
        this.db.likedTrack.count({ where: { userId: user.id } }),
      ])

    const seenPlaylistIds = new Set<string>()
    const items: Array<{ kind: 'playlist' | 'album' | 'artist'; sortAt: Date; item: Record<string, unknown> }> = []

    for (const pl of ownedPlaylists) {
      seenPlaylistIds.add(pl.id)
      items.push({ kind: 'playlist', sortAt: pl.updatedAt, item: pl })
    }
    for (const row of collabPlaylists) {
      if (!seenPlaylistIds.has(row.playlist.id)) {
        seenPlaylistIds.add(row.playlist.id)
        const sortAt = row.playlist.updatedAt > row.createdAt ? row.playlist.updatedAt : row.createdAt
        items.push({ kind: 'playlist', sortAt, item: row.playlist })
      }
    }
    for (const row of followedPlaylists) {
      if (!seenPlaylistIds.has(row.playlist.id)) {
        seenPlaylistIds.add(row.playlist.id)
        items.push({ kind: 'playlist', sortAt: row.createdAt, item: row.playlist })
      }
    }
    for (const row of savedAlbums) {
      items.push({ kind: 'album', sortAt: row.createdAt, item: row.album })
    }
    for (const row of followedArtists) {
      items.push({ kind: 'artist', sortAt: row.createdAt, item: row.artist })
    }

    items.sort((a, b) => b.sortAt.getTime() - a.sortAt.getTime())

    return { likedTracksCount, items }
  }

  async likedTracks(query: CursorPaginationDto, user: User) {
    const limit = query.limit ?? 20

    const rows = await this.db.likedTrack.findMany({
      where: { userId: user.id },
      cursor: query.cursor ? { userId_trackId: { userId: user.id, trackId: query.cursor } } : undefined,
      orderBy: { createdAt: 'desc' },
      select: {
        trackId: true,
        createdAt: true,
        track: {
          include: {
            album: {
              select: { id: true, title: true, slug: true, cover: true, blurhash: true, color: true },
            },
            artists: {
              orderBy: { order: 'asc' },
              include: {
                artist: { select: { id: true, name: true, slug: true, avatar: true } },
              },
            },
          },
        },
      },
      take: limit + 1,
    })

    let nextCursor: string | null = null
    if (rows.length > limit) {
      const next = rows.pop()!
      nextCursor = next.trackId
    }

    return {
      tracks: rows.map(r => ({
        likedAt: r.createdAt,
        track: serializeTrack(r.track),
      })),
      cursor: nextCursor,
    }
  }

  async likeTrack(trackId: string, user: User) {
    const track = await this.db.track.findUnique({
      where: { id: trackId },
      select: { id: true, status: true },
    })
    if (!track || track.status !== TrackStatus.ready) throw new TrackNotFoundError()

    try {
      await this.db.likedTrack.create({ data: { userId: user.id, trackId } })
    } catch (err) {
      if (isUniqueViolation(err)) return { liked: true }
      throw err
    }

    return { liked: true }
  }

  async unlikeTrack(trackId: string, user: User) {
    await this.db.likedTrack.deleteMany({ where: { userId: user.id, trackId } })
    return { liked: false }
  }

  async savedAlbums(query: CursorPaginationDto, user: User) {
    const limit = query.limit ?? 20

    const rows = await this.db.savedAlbum.findMany({
      where: { userId: user.id },
      cursor: query.cursor ? { userId_albumId: { userId: user.id, albumId: query.cursor } } : undefined,
      orderBy: { createdAt: 'desc' },
      select: {
        albumId: true,
        createdAt: true,
        album: {
          select: {
            id: true,
            title: true,
            slug: true,
            type: true,
            cover: true,
            blurhash: true,
            color: true,
            trackCount: true,
            durationMs: true,
            artist: { select: { id: true, name: true, slug: true } },
          },
        },
      },
      take: limit + 1,
    })

    let nextCursor: string | null = null
    if (rows.length > limit) {
      const next = rows.pop()!
      nextCursor = next.albumId
    }

    return {
      albums: rows.map(r => ({ savedAt: r.createdAt, album: r.album })),
      cursor: nextCursor,
    }
  }

  async saveAlbum(albumId: string, user: User) {
    const album = await this.db.album.findUnique({
      where: { id: albumId },
      select: { id: true, status: true },
    })
    if (!album || album.status !== AlbumStatus.published) throw new AlbumNotFoundError()

    try {
      await this.db.savedAlbum.create({ data: { userId: user.id, albumId } })
    } catch (err) {
      if (isUniqueViolation(err)) return { saved: true }
      throw err
    }

    return { saved: true }
  }

  async unsaveAlbum(albumId: string, user: User) {
    await this.db.savedAlbum.deleteMany({ where: { userId: user.id, albumId } })
    return { saved: false }
  }

  async followedArtists(query: CursorPaginationDto, user: User) {
    const limit = query.limit ?? 20

    const rows = await this.db.artistFollow.findMany({
      where: { userId: user.id },
      cursor: query.cursor ? { userId_artistId: { userId: user.id, artistId: query.cursor } } : undefined,
      orderBy: { createdAt: 'desc' },
      select: {
        artistId: true,
        createdAt: true,
        artist: {
          select: {
            id: true,
            name: true,
            slug: true,
            avatar: true,
            blurhash: true,
            color: true,
            followerCount: true,
          },
        },
      },
      take: limit + 1,
    })

    let nextCursor: string | null = null
    if (rows.length > limit) {
      const next = rows.pop()!
      nextCursor = next.artistId
    }

    return {
      artists: rows.map(r => ({ followedAt: r.createdAt, artist: r.artist })),
      cursor: nextCursor,
    }
  }

  async followArtist(artistId: string, user: User) {
    const artist = await this.db.artist.findUnique({
      where: { id: artistId },
      select: { id: true },
    })
    if (!artist) throw new ArtistNotFoundError()

    try {
      await this.db.$transaction([
        this.db.artistFollow.create({ data: { userId: user.id, artistId } }),
        this.db.artist.update({
          where: { id: artistId },
          data: { followerCount: { increment: 1 } },
        }),
      ])
    } catch (err) {
      if (isUniqueViolation(err)) return { following: true }
      throw err
    }

    return { following: true }
  }

  async unfollowArtist(artistId: string, user: User) {
    await this.db.$transaction(async tx => {
      const deleted = await tx.artistFollow.deleteMany({
        where: { userId: user.id, artistId },
      })

      if (deleted.count > 0) {
        await tx.artist.update({
          where: { id: artistId },
          data: { followerCount: { decrement: 1 } },
        })
      }
    })

    return { following: false }
  }
}
