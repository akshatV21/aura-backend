import { Injectable } from '@nestjs/common'
import { DatabaseService } from '@app/database'
import { User } from '@app/utils'
import { TrackStatus } from 'generated/prisma/enums'
import { InvalidPlayEventError, TrackNotStreamableError } from '../utils/errors'
import { PlayEventDto } from './dtos/play-event.dto'
import { PlayerProducerService } from './player-producer.service'

@Injectable()
export class PlayEventsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly producer: PlayerProducerService,
  ) {}

  async ingest(data: PlayEventDto, user: User) {
    const track = await this.db.track.findUnique({
      where: { id: data.trackId },
      select: {
        id: true,
        status: true,
        durationMs: true,
        album: { select: { artistId: true, status: true } },
      },
    })

    if (!track || track.status !== TrackStatus.ready) {
      throw new TrackNotStreamableError()
    }

    if (track.durationMs !== null && data.msPlayed > track.durationMs * 2 + 5000) {
      throw new InvalidPlayEventError('Reported msPlayed exceeds reasonable track duration bounds.')
    }

    const msPlayed = track.durationMs !== null ? Math.min(data.msPlayed, track.durationMs) : data.msPlayed

    await this.producer.enqueuePlay({
      userId: user.id,
      trackId: track.id,
      artistId: track.album.artistId,
      durationMs: track.durationMs ?? 0,
      msPlayed,
      reason: data.reason,
      contextType: data.contextType ?? null,
      contextId: data.contextId ?? null,
      playedAt: new Date().toISOString(),
    })
  }
}
