import { DatabaseService } from '@app/database'
import { ContextType, Role, TrackStatus } from 'generated/prisma/enums'
import { DeepMockProxy, mockDeep } from 'jest-mock-extended'
import { InvalidPlayEventError, TrackNotStreamableError } from '../utils/errors'
import { PlayEventsService } from './play-events.service'
import { PlayerProducerService } from './player-producer.service'

describe('PlayEventsService', () => {
  let db: DeepMockProxy<DatabaseService>
  let producer: jest.Mocked<PlayerProducerService>
  let service: PlayEventsService

  const user = { id: 'user_1', role: Role.user }

  beforeEach(() => {
    db = mockDeep<DatabaseService>()
    producer = {
      enqueuePlay: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<PlayerProducerService>
    service = new PlayEventsService(db, producer)
  })

  it('rejects play events for missing or non-ready tracks', async () => {
    db.track.findUnique.mockResolvedValue(null)
    await expect(service.ingest({ trackId: 'trk_1', msPlayed: 35_000, reason: 'end' }, user)).rejects.toThrow(
      TrackNotStreamableError,
    )
  })

  it('rejects wildly out-of-bounds msPlayed values', async () => {
    db.track.findUnique.mockResolvedValue({
      id: 'trk_1',
      status: TrackStatus.ready,
      durationMs: 100_000,
      album: { artistId: 'art_1' },
    } as any)

    await expect(service.ingest({ trackId: 'trk_1', msPlayed: 500_000, reason: 'end' }, user)).rejects.toThrow(
      InvalidPlayEventError,
    )
  })

  it('clamps msPlayed to durationMs and enqueues play event job', async () => {
    db.track.findUnique.mockResolvedValue({
      id: 'trk_1',
      status: TrackStatus.ready,
      durationMs: 180_000,
      album: { artistId: 'art_1' },
    } as any)

    await service.ingest(
      { trackId: 'trk_1', msPlayed: 185_000, reason: 'end', contextType: ContextType.playlist, contextId: 'pl_1' },
      user,
    )

    expect(producer.enqueuePlay).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_1',
        trackId: 'trk_1',
        artistId: 'art_1',
        durationMs: 180_000,
        msPlayed: 180_000,
        reason: 'end',
        contextType: ContextType.playlist,
        contextId: 'pl_1',
      }),
    )
  })
})
