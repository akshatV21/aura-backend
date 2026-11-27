import { Logger, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets'
import { Authorize, User } from '@app/utils'
import { Server, Socket } from 'socket.io'
import { PresenceService } from './presence.service'

@WebSocketGateway({ path: '/ws/gateway' })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server

  private readonly logger = new Logger(RealtimeGateway.name)

  constructor(
    private readonly config: ConfigService,
    private readonly presence: PresenceService,
  ) {}

  private getSocketData(client: Socket): { user?: User; deviceId?: string } {
    const data = client.data as Record<string, unknown> | undefined
    const rawUser = data?.user as User | undefined
    const user = rawUser && typeof rawUser.id === 'string' ? rawUser : undefined
    const deviceId = typeof data?.deviceId === 'string' ? data.deviceId : undefined
    return { user, deviceId }
  }

  async handleConnection(client: Socket) {
    try {
      const authHeader = client.handshake.headers.authorization
      const authPayload = client.handshake.auth as Record<string, unknown> | undefined
      const rawToken =
        typeof authPayload?.token === 'string'
          ? authPayload.token
          : typeof authHeader === 'string'
            ? authHeader.split(' ')[1]
            : undefined

      if (!rawToken) {
        throw new UnauthorizedException('No token provided')
      }

      const payload = Authorize.validateToken(rawToken, this.config.getOrThrow<string>('AUTH_KEY'))
      const socketData = client.data as Record<string, unknown>
      socketData.user = payload
      await client.join(`user_${payload.id}`)

      const { deviceId, devices } = await this.presence.registerConnection(payload.id, client.id, {
        deviceId: typeof authPayload?.deviceId === 'string' ? authPayload.deviceId : undefined,
        deviceName: typeof authPayload?.deviceName === 'string' ? authPayload.deviceName : undefined,
        deviceType: typeof authPayload?.deviceType === 'string' ? authPayload.deviceType : undefined,
      })
      socketData.deviceId = deviceId

      this.server.to(`user_${payload.id}`).emit('devices:update', { devices })
      this.logger.log(`Client connected: ${client.id} (User: ${payload.id}, Device: ${deviceId})`)
    } catch {
      this.logger.warn(`Unauthorized connection attempt: ${client.id}`)
      client.disconnect()
    }
  }

  async handleDisconnect(client: Socket) {
    const { user, deviceId } = this.getSocketData(client)

    if (user) {
      const { devices } = await this.presence.unregisterConnection(user.id, client.id, deviceId).catch(() => ({
        remainingSockets: 0,
        devices: [],
      }))
      this.server.to(`user_${user.id}`).emit('devices:update', { devices })
    }

    this.logger.log(`Client disconnected: ${client.id} (User: ${user?.id ?? 'Unknown'})`)
  }

  @SubscribeMessage('heartbeat')
  async handleHeartbeat(@ConnectedSocket() client: Socket) {
    const { user, deviceId } = this.getSocketData(client)
    if (!user) return

    await this.presence.heartbeat(user.id, client.id, deviceId ?? client.id)

    return { event: 'heartbeat:ack', data: { ts: Date.now() } }
  }

  @SubscribeMessage('ping')
  handlePing(@MessageBody() data: unknown, @ConnectedSocket() client: Socket) {
    const { user } = this.getSocketData(client)
    this.logger.debug(`Received ping from user ${user?.id ?? 'Unknown'}`)

    return { event: 'pong', data: { message: 'Gateway is alive!', received: data } }
  }
}
